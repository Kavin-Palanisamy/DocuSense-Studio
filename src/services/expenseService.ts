import { expenseRepository, type ExpenseRepository } from './expenseRepository';
import {
  DEFAULT_SPEND_SETTINGS,
  type ExpenseCategory,
  type ExpenseRecord,
  type SpendSettings,
} from '../types/expense';

export async function loadSpendWorkspaceState(repo: ExpenseRepository = expenseRepository): Promise<{
  expenses: ExpenseRecord[];
  categories: ExpenseCategory[];
  settings: SpendSettings;
}> {
  const [expenses, categories, settings] = await Promise.all([
    repo.getAllExpenses(),
    repo.getCategories(),
    repo.getSettings(),
  ]);
  return { expenses, categories, settings };
}

export async function saveConfirmedExpense(
  record: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  repo: ExpenseRepository = expenseRepository
): Promise<ExpenseRecord> {
  const now = new Date().toISOString();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const full: ExpenseRecord = {
    ...record,
    id,
    createdAt: now,
    updatedAt: now,
  };
  await repo.saveExpense(full);
  return full;
}

export async function updateConfirmedExpense(
  record: ExpenseRecord,
  repo: ExpenseRepository = expenseRepository
): Promise<ExpenseRecord> {
  const updated: ExpenseRecord = {
    ...record,
    updatedAt: new Date().toISOString(),
  };
  await repo.updateExpense(updated);
  return updated;
}

export async function removeConfirmedExpense(
  id: string,
  repo: ExpenseRepository = expenseRepository
): Promise<void> {
  await repo.deleteExpense(id);
}

export function exportExpensesToCsv(expenses: ExpenseRecord[], categories: ExpenseCategory[]): string {
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Other';
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = ['ID', 'Merchant', 'Date', 'Category', 'Amount', 'Currency', 'Status', 'Invoice Number'].join(',');
  const rows = expenses.map((e) =>
    [
      esc(e.id),
      esc(e.merchant),
      esc(e.expenseDate),
      esc(catName(e.categoryId)),
      (e.amountMinor / 100).toFixed(2),
      esc(e.currency),
      esc(e.verificationStatus),
      esc(e.invoiceNumber ?? ''),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function exportExpensesToJson(expenses: ExpenseRecord[]): string {
  const sanitized = expenses.map(({ imageBlob: _blob, ...rest }) => rest);
  return JSON.stringify(sanitized, null, 2);
}

export { DEFAULT_SPEND_SETTINGS };
