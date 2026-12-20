import { getCsrfToken, notifyUnauthorized } from './authApi';
import { DEFAULT_CATEGORIES } from './categoryMapping';
import {
  DEFAULT_SPEND_SETTINGS,
  type ExpenseCategory,
  type ExpenseRecord,
  type SpendSettings,
} from '../types/expense';

export interface ExpenseRepository {
  getAllExpenses(): Promise<ExpenseRecord[]>;
  getExpenseById(id: string): Promise<ExpenseRecord | null>;
  saveExpense(expense: ExpenseRecord): Promise<void>;
  updateExpense(expense: ExpenseRecord): Promise<void>;
  deleteExpense(id: string): Promise<void>;
  clearAllExpenses(): Promise<void>;
  getCategories(): Promise<ExpenseCategory[]>;
  saveCategories(categories: ExpenseCategory[]): Promise<void>;
  getSettings(): Promise<SpendSettings>;
  saveSettings(settings: SpendSettings): Promise<void>;
}

const DB_NAME = 'docusense_spend_db';
const DB_VERSION = 1;
const STORE_EXPENSES = 'expenses';
const STORE_CATEGORIES = 'categories';
const STORE_SETTINGS = 'settings';

export class IndexedDbExpenseRepository implements ExpenseRepository {
  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_EXPENSES)) {
          db.createObjectStore(STORE_EXPENSES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
          db.createObjectStore(STORE_CATEGORIES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    });
  }

  async getAllExpenses(): Promise<ExpenseRecord[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EXPENSES, 'readonly');
      const req = tx.objectStore(STORE_EXPENSES).getAll();
      req.onsuccess = () => {
        const rows = (req.result as ExpenseRecord[]) ?? [];
        rows.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async getExpenseById(id: string): Promise<ExpenseRecord | null> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EXPENSES, 'readonly');
      const req = tx.objectStore(STORE_EXPENSES).get(id);
      req.onsuccess = () => resolve((req.result as ExpenseRecord) ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async saveExpense(expense: ExpenseRecord): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EXPENSES, 'readwrite');
      tx.objectStore(STORE_EXPENSES).put(expense);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async updateExpense(expense: ExpenseRecord): Promise<void> {
    return this.saveExpense({ ...expense, updatedAt: new Date().toISOString() });
  }

  async deleteExpense(id: string): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EXPENSES, 'readwrite');
      tx.objectStore(STORE_EXPENSES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async clearAllExpenses(): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EXPENSES, 'readwrite');
      tx.objectStore(STORE_EXPENSES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getCategories(): Promise<ExpenseCategory[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CATEGORIES, 'readonly');
      const req = tx.objectStore(STORE_CATEGORIES).getAll();
      req.onsuccess = () => {
        const rows = (req.result as ExpenseCategory[]) ?? [];
        resolve(rows.length > 0 ? rows : DEFAULT_CATEGORIES);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async saveCategories(categories: ExpenseCategory[]): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CATEGORIES, 'readwrite');
      const store = tx.objectStore(STORE_CATEGORIES);
      store.clear();
      for (const cat of categories) {
        store.put(cat);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getSettings(): Promise<SpendSettings> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get('user_settings');
      req.onsuccess = () => {
        const rec = req.result as { key: string; value: SpendSettings } | undefined;
        resolve(rec ? { ...DEFAULT_SPEND_SETTINGS, ...rec.value } : DEFAULT_SPEND_SETTINGS);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async saveSettings(settings: SpendSettings): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      tx.objectStore(STORE_SETTINGS).put({ key: 'user_settings', value: settings });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export class InMemoryExpenseRepository implements ExpenseRepository {
  private expenses = new Map<string, ExpenseRecord>();
  private categories: ExpenseCategory[] = [...DEFAULT_CATEGORIES];
  private settings: SpendSettings = { ...DEFAULT_SPEND_SETTINGS };

  async getAllExpenses(): Promise<ExpenseRecord[]> {
    return Array.from(this.expenses.values()).sort(
      (a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt)
    );
  }

  async getExpenseById(id: string): Promise<ExpenseRecord | null> {
    return this.expenses.get(id) ?? null;
  }

  async saveExpense(expense: ExpenseRecord): Promise<void> {
    this.expenses.set(expense.id, expense);
  }

  async updateExpense(expense: ExpenseRecord): Promise<void> {
    this.expenses.set(expense.id, { ...expense, updatedAt: new Date().toISOString() });
  }

  async deleteExpense(id: string): Promise<void> {
    this.expenses.delete(id);
  }

  async clearAllExpenses(): Promise<void> {
    this.expenses.clear();
  }

  async getCategories(): Promise<ExpenseCategory[]> {
    return [...this.categories];
  }

  async saveCategories(categories: ExpenseCategory[]): Promise<void> {
    this.categories = [...categories];
  }

  async getSettings(): Promise<SpendSettings> {
    return { ...this.settings };
  }

  async saveSettings(settings: SpendSettings): Promise<void> {
    this.settings = { ...settings };
  }
}

export const localIndexedDbRepository: ExpenseRepository =
  typeof indexedDB !== 'undefined'
    ? new IndexedDbExpenseRepository()
    : new InMemoryExpenseRepository();

export class ApiExpenseRepository implements ExpenseRepository {
  private prefsRepo: ExpenseRepository;

  constructor(prefsRepo: ExpenseRepository = localIndexedDbRepository) {
    this.prefsRepo = prefsRepo;
  }

  async getAllExpenses(): Promise<ExpenseRecord[]> {
    const res = await fetch('/api/expenses?limit=200', { credentials: 'include' });
    if (res.status === 401) notifyUnauthorized();
    const data = (await res.json().catch(() => ({}))) as { expenses?: ExpenseRecord[]; error?: string };
    if (!res.ok) {
      throw new Error(data.error || `Failed to load expenses (${res.status})`);
    }
    return data.expenses ?? [];
  }

  async getExpenseById(id: string): Promise<ExpenseRecord | null> {
    const res = await fetch(`/api/expenses/${encodeURIComponent(id)}`, { credentials: 'include' });
    if (res.status === 404) return null;
    const data = (await res.json().catch(() => ({}))) as { expense?: ExpenseRecord; error?: string };
    if (!res.ok) {
      throw new Error(data.error || `Failed to load expense (${res.status})`);
    }
    return data.expense ?? null;
  }

  private buildMetadataPayload(expense: ExpenseRecord) {
    return {
      id: expense.id && /^[0-9a-f-]{36}$/i.test(expense.id) ? expense.id : undefined,
      merchant: expense.merchant,
      expenseDate: expense.expenseDate,
      category: expense.categoryId,
      amountMinor: expense.amountMinor,
      currency: expense.currency,
      invoiceNumber: expense.invoiceNumber ?? null,
      documentType: expense.documentType ?? null,
      classificationConfidence: expense.classificationConfidence ?? null,
      ocrConfidence: expense.ocrConfidence ?? null,
      reviewStatus: expense.verificationStatus,
      needsManualReview: expense.needsManualReview,
      financialValidationStatus: expense.financialValidationStatus ?? null,
      discrepancies: expense.discrepancies ?? [],
      extractedData: expense.extractedDetails ? (expense.extractedDetails as unknown as Record<string, unknown>) : null,
    };
  }

  async saveExpense(expense: ExpenseRecord): Promise<void> {
    const metadata = this.buildMetadataPayload(expense);
    const csrf = getCsrfToken();
    let res: Response;
    if (expense.imageBlob) {
      const form = new FormData();
      form.append('file', expense.imageBlob, expense.originalFilename || 'receipt.jpg');
      form.append('metadata', JSON.stringify(metadata));
      res = await fetch('/api/expenses', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf },
        body: form,
      });
    } else {
      res = await fetch('/api/expenses', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(metadata),
      });
    }
    if (res.status === 401) notifyUnauthorized();
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to save expense (${res.status})`);
    }
  }

  async importLocalExpense(expense: ExpenseRecord): Promise<'created' | 'skipped_duplicate'> {
    const metadata = this.buildMetadataPayload(expense);
    const csrf = getCsrfToken();
    let res: Response;
    if (expense.imageBlob) {
      const form = new FormData();
      form.append('file', expense.imageBlob, expense.originalFilename || 'receipt.jpg');
      form.append('metadata', JSON.stringify(metadata));
      res = await fetch('/api/expenses/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf },
        body: form,
      });
    } else {
      res = await fetch('/api/expenses/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(metadata),
      });
    }
    const data = (await res.json().catch(() => ({}))) as { status?: 'created' | 'skipped_duplicate'; error?: string };
    if (!res.ok) {
      throw new Error(data.error || `Import failed (${res.status})`);
    }
    return data.status ?? 'created';
  }

  async updateExpense(expense: ExpenseRecord): Promise<void> {
    const res = await fetch(`/api/expenses/${encodeURIComponent(expense.id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrfToken() },
      body: JSON.stringify({
        merchant: expense.merchant,
        amountMinor: expense.amountMinor,
        category: expense.categoryId,
        expenseDate: expense.expenseDate,
        reviewStatus: expense.verificationStatus,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to update expense (${res.status})`);
    }
  }

  async deleteExpense(id: string): Promise<void> {
    const res = await fetch(`/api/expenses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-CSRF-Token': getCsrfToken() },
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to delete expense (${res.status})`);
    }
  }

  async clearAllExpenses(): Promise<void> {
    const all = await this.getAllExpenses();
    for (const e of all) {
      await this.deleteExpense(e.id);
    }
  }

  getCategories(): Promise<ExpenseCategory[]> {
    return this.prefsRepo.getCategories();
  }

  saveCategories(categories: ExpenseCategory[]): Promise<void> {
    return this.prefsRepo.saveCategories(categories);
  }

  getSettings(): Promise<SpendSettings> {
    return this.prefsRepo.getSettings();
  }

  saveSettings(settings: SpendSettings): Promise<void> {
    return this.prefsRepo.saveSettings(settings);
  }
}

export const apiExpenseRepository = new ApiExpenseRepository(localIndexedDbRepository);

export const expenseRepository: ExpenseRepository = localIndexedDbRepository;
