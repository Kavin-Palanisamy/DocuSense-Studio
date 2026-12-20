import type { ExpenseRecord } from '../types/expense';

export async function computeFileSha256(file: Blob): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const buffer = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  duplicateType: 'exact_file_hash' | 'repeated_purchase' | 'none';
  reason: string | null;
  matchedExpense?: ExpenseRecord;
}

export function detectPossibleDuplicate(
  candidate: {
    imageHash?: string | null;
    merchant: string;
    expenseDate: string;
    amountMinor: number;
  },
  existing: ExpenseRecord[]
): DuplicateCheckResult {
  if (candidate.imageHash) {
    const byHash = existing.find((e) => e.imageHash && e.imageHash === candidate.imageHash);
    if (byHash) {
      return {
        isDuplicate: true,
        duplicateType: 'exact_file_hash',
        reason: `Accidental duplicate upload detected (identical SHA-256 receipt file) — already saved for ${byHash.merchant} on ${byHash.expenseDate}.`,
        matchedExpense: byHash,
      };
    }
  }

  const normMerchant = candidate.merchant.trim().toLowerCase();
  if (normMerchant && candidate.amountMinor > 0 && candidate.expenseDate) {
    const byFields = existing.find(
      (e) =>
        e.merchant.trim().toLowerCase() === normMerchant &&
        e.expenseDate === candidate.expenseDate &&
        e.amountMinor === candidate.amountMinor
    );
    if (byFields) {
      return {
        isDuplicate: true,
        duplicateType: 'repeated_purchase',
        reason: `Possible repeated purchase: ${byFields.merchant} on ${byFields.expenseDate} with the same amount already exists.`,
        matchedExpense: byFields,
      };
    }
  }

  return { isDuplicate: false, duplicateType: 'none', reason: null };
}
