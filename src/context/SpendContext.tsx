import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { checkHealth } from '../services/analyzeApi';
import {
  apiExpenseRepository,
  localIndexedDbRepository,
  type ExpenseRepository,
} from '../services/expenseRepository';
import {
  loadSpendWorkspaceState,
  removeConfirmedExpense,
  saveConfirmedExpense,
  updateConfirmedExpense,
} from '../services/expenseService';
import {
  DEFAULT_SPEND_SETTINGS,
  type DateRangePreset,
  type ExpenseCategory,
  type ExpenseRecord,
  type SpendSettings,
} from '../types/expense';

export type StorageMode = 'postgresql' | 'indexeddb';

export interface MigrationSummary {
  total: number;
  imported: number;
  skippedDuplicates: number;
}

interface SpendContextValue {
  expenses: ExpenseRecord[];
  categories: ExpenseCategory[];
  settings: SpendSettings;
  storageMode: StorageMode;
  localMigrationCount: number;
  loading: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  dateRange: DateRangePreset;
  setDateRange: (r: DateRangePreset) => void;
  addExpense: (record: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<ExpenseRecord>;
  editExpense: (record: ExpenseRecord) => Promise<ExpenseRecord>;
  deleteExpense: (id: string) => Promise<void>;
  updateCategories: (categories: ExpenseCategory[]) => Promise<void>;
  updateSettings: (settings: SpendSettings) => Promise<void>;
  dismissBudgetAlert: (alertKey: string) => Promise<void>;
  setRecurringDecision: (key: string, decision: 'confirmed' | 'dismissed') => Promise<void>;
  importLocalExpensesToPostgres: () => Promise<MigrationSummary>;
  clearAllLocalExpenses: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SpendContext = createContext<SpendContextValue | null>(null);

export const SpendProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [settings, setSettings] = useState<SpendSettings>(DEFAULT_SPEND_SETTINGS);
  const [storageMode, setStorageMode] = useState<StorageMode>('indexeddb');
  const [localMigrationCount, setLocalMigrationCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRangePreset>(DEFAULT_SPEND_SETTINGS.defaultDateRange);

  const activeRepo = useCallback(
    (mode: StorageMode): ExpenseRepository =>
      mode === 'postgresql' ? apiExpenseRepository : localIndexedDbRepository,
    []
  );

  const refresh = useCallback(async () => {
    if (!isAuthenticated || !user) {
      setExpenses([]);
      setLocalMigrationCount(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let mode: StorageMode = 'indexeddb';
      try {
        const health = await checkHealth();
        if (health.ok && health.databaseConnected) {
          mode = 'postgresql';
        }
      } catch {
        mode = 'indexeddb';
      }
      setStorageMode(mode);

      const repo = activeRepo(mode);
      const state = await loadSpendWorkspaceState(repo);
      setExpenses(state.expenses);
      setCategories(state.categories);
      setSettings(state.settings);
      setDateRange(state.settings.defaultDateRange);

      if (mode === 'postgresql') {
        const localRows = await localIndexedDbRepository.getAllExpenses();
        const serverHashes = new Set(state.expenses.map((e) => e.imageHash).filter(Boolean));
        const serverIds = new Set(state.expenses.map((e) => e.id));
        const pending = localRows.filter(
          (l) => !serverIds.has(l.id) && !(l.imageHash && serverHashes.has(l.imageHash))
        );
        setLocalMigrationCount(pending.length);
      } else {
        setLocalMigrationCount(0);
      }
    } finally {
      setLoading(false);
    }
  }, [activeRepo, isAuthenticated, user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addExpense = async (record: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
    const repo = activeRepo(storageMode);
    const saved = await saveConfirmedExpense(record, repo);
    if (storageMode === 'postgresql') {
      const fresh = await repo.getAllExpenses();
      setExpenses(fresh);
    } else {
      setExpenses((prev) =>
        [saved, ...prev].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt))
      );
    }
    const norm = record.merchant.trim().toLowerCase();
    if (norm && record.categoryId) {
      const nextOverrides = { ...(settings.merchantCategoryOverrides ?? {}), [norm]: record.categoryId };
      const nextSettings = { ...settings, merchantCategoryOverrides: nextOverrides };
      await localIndexedDbRepository.saveSettings(nextSettings);
      setSettings(nextSettings);
    }
    return saved;
  };

  const editExpense = async (record: ExpenseRecord) => {
    const repo = activeRepo(storageMode);
    const updated = await updateConfirmedExpense(record, repo);
    setExpenses((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    const norm = record.merchant.trim().toLowerCase();
    if (norm && record.categoryId) {
      const nextOverrides = { ...(settings.merchantCategoryOverrides ?? {}), [norm]: record.categoryId };
      const nextSettings = { ...settings, merchantCategoryOverrides: nextOverrides };
      await localIndexedDbRepository.saveSettings(nextSettings);
      setSettings(nextSettings);
    }
    return updated;
  };

  const deleteExpense = async (id: string) => {
    const repo = activeRepo(storageMode);
    await removeConfirmedExpense(id, repo);
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  };

  const updateCategories = async (next: ExpenseCategory[]) => {
    await localIndexedDbRepository.saveCategories(next);
    setCategories(next);
  };

  const updateSettings = async (next: SpendSettings) => {
    await localIndexedDbRepository.saveSettings(next);
    setSettings(next);
    setDateRange(next.defaultDateRange);
  };

  const dismissBudgetAlert = async (alertKey: string) => {
    const next = { ...settings, dismissedBudgetAlertKey: alertKey };
    await localIndexedDbRepository.saveSettings(next);
    setSettings(next);
  };

  const setRecurringDecision = async (key: string, decision: 'confirmed' | 'dismissed') => {
    const nextDecisions = { ...(settings.recurringDecisions ?? {}), [key]: decision };
    const next = { ...settings, recurringDecisions: nextDecisions };
    await localIndexedDbRepository.saveSettings(next);
    setSettings(next);
  };

  const importLocalExpensesToPostgres = async (): Promise<MigrationSummary> => {
    const localRows = await localIndexedDbRepository.getAllExpenses();
    let imported = 0;
    let skippedDuplicates = 0;
    for (const row of localRows) {
      const status = await apiExpenseRepository.importLocalExpense(row);
      if (status === 'created') imported += 1;
      else skippedDuplicates += 1;
    }
    await refresh();
    return { total: localRows.length, imported, skippedDuplicates };
  };

  const clearAllLocalExpenses = async () => {
    await activeRepo(storageMode).clearAllExpenses();
    setExpenses([]);
  };

  return (
    <SpendContext.Provider
      value={{
        expenses,
        categories,
        settings,
        storageMode,
        localMigrationCount,
        loading,
        searchQuery,
        setSearchQuery,
        dateRange,
        setDateRange,
        addExpense,
        editExpense,
        deleteExpense,
        updateCategories,
        updateSettings,
        dismissBudgetAlert,
        setRecurringDecision,
        importLocalExpensesToPostgres,
        clearAllLocalExpenses,
        refresh,
      }}
    >
      {children}
    </SpendContext.Provider>
  );
};

export function useSpend(): SpendContextValue {
  const ctx = useContext(SpendContext);
  if (!ctx) {
    throw new Error('useSpend must be used within SpendProvider');
  }
  return ctx;
}
