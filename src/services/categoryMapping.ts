import type { AnalysisResult } from '../types/document';
import type { ExpenseCategory } from '../types/expense';

export const DEFAULT_CATEGORIES: ExpenseCategory[] = [
  { id: 'groceries', name: 'Groceries', color: '#107C10', icon: 'Cart', isDefault: true },
  { id: 'food_restaurants', name: 'Food and Restaurants', color: '#D83B01', icon: 'Food', isDefault: true },
  { id: 'healthcare', name: 'Healthcare', color: '#C50F1F', icon: 'HeartPulse', isDefault: true },
  { id: 'shopping', name: 'Shopping', color: '#8764B8', icon: 'ShoppingBag', isDefault: true },
  { id: 'travel', name: 'Travel', color: '#0078D4', icon: 'Airplane', isDefault: true },
  { id: 'utilities', name: 'Utilities', color: '#038387', icon: 'Flash', isDefault: true },
  { id: 'entertainment', name: 'Entertainment', color: '#CA5010', icon: 'Ticket', isDefault: true },
  { id: 'other', name: 'Other', color: '#605E5C', icon: 'Tag', isDefault: true },
];

export function mapDocumentToExpenseCategory(
  result: AnalysisResult,
  merchantName?: string,
  merchantOverrides?: Record<string, string>
): string {
  const normMerchant = (merchantName ?? '').trim().toLowerCase();
  if (normMerchant && merchantOverrides?.[normMerchant]) {
    return merchantOverrides[normMerchant];
  }

  const docType = result.categoryExtraction?.extractorCategory ?? result.classification?.documentType ?? 'unknown_document';
  if (docType === 'supermarket_receipt') return 'groceries';
  if (docType === 'restaurant_receipt') return 'food_restaurants';
  if (docType === 'medical_bill') return 'healthcare';
  if (docType === 'electricity_bill') return 'utilities';

  const text = (result.content ?? '').toLowerCase();
  if (docType === 'general_invoice') {
    if (/(?:flight|airline|hotel|uber|ola|rail|train|fuel|petrol|diesel|travel)/.test(text)) {
      return 'travel';
    }
    if (/(?:cinema|movie|concert|ticket|streaming|entertainment)/.test(text)) {
      return 'entertainment';
    }
    if (/(?:retail|apparel|clothing|electronics|amazon|flipkart|store)/.test(text)) {
      return 'shopping';
    }
    return 'other';
  }
  return 'other';
}

export function getCategoryName(categoryId: string, categories: ExpenseCategory[]): string {
  return categories.find((c) => c.id === categoryId)?.name ?? 'Other';
}
