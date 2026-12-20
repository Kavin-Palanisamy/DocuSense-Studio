import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { STORAGE_DOCUMENTS_DIR } from './historyService.js';
import { detectFileTypeFromSignature } from './paddleOcrService.js';

export const EXPENSE_RECEIPTS_DIR = path.resolve(STORAGE_DOCUMENTS_DIR, '..', 'expense_receipts');
const MAX_RECEIPT_BYTES = 20 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.webp': 'image/webp',
};

export interface SavedReceiptFile {
  storedFileName: string;
  originalFileName: string;
  mimeType: string;
  sha256Hash: string;
  fileSizeBytes: number;
}

export function saveReceiptAttachmentFile(fileBuffer: Buffer, originalFilename: string): SavedReceiptFile {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new Error('Receipt attachment is empty.');
  }
  if (fileBuffer.length > MAX_RECEIPT_BYTES) {
    throw new Error('Receipt attachment exceeds 20 MB limit.');
  }

  const verifiedExt = detectFileTypeFromSignature(fileBuffer);
  if (!verifiedExt) {
    throw new Error('Unsupported or invalid receipt file signature. Supported: JPG, PNG, WEBP, TIFF, BMP, PDF.');
  }

  const sha256Hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
  const storedFileName = `${crypto.randomUUID()}${verifiedExt}`;
  fs.mkdirSync(EXPENSE_RECEIPTS_DIR, { recursive: true });

  const destPath = resolveSafeReceiptPath(storedFileName);
  fs.writeFileSync(destPath, fileBuffer);

  return {
    storedFileName,
    originalFileName: path.basename(originalFilename || `receipt${verifiedExt}`),
    mimeType: MIME_BY_EXT[verifiedExt] ?? 'application/octet-stream',
    sha256Hash,
    fileSizeBytes: fileBuffer.length,
  };
}

export function resolveSafeReceiptPath(storedFileName: string): string {
  const cleanName = path.basename(storedFileName);
  if (!cleanName || cleanName !== storedFileName || storedFileName.includes('..')) {
    throw new Error('Invalid receipt storage key.');
  }
  const resolved = path.resolve(EXPENSE_RECEIPTS_DIR, cleanName);
  const rootWithSep = EXPENSE_RECEIPTS_DIR.endsWith(path.sep)
    ? EXPENSE_RECEIPTS_DIR
    : `${EXPENSE_RECEIPTS_DIR}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) {
    throw new Error('Path traversal rejected.');
  }
  return resolved;
}

export function deleteReceiptAttachmentFile(storedFileName: string): void {
  try {
    const safePath = resolveSafeReceiptPath(storedFileName);
    if (fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  } catch {
    // Ignore cleanup errors for missing/invalid files
  }
}
