import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  deleteReceiptAttachmentFile,
  resolveSafeReceiptPath,
  saveReceiptAttachmentFile,
} from './expenseStorageService.js';

test('saveReceiptAttachmentFile validates magic bytes, hashes SHA-256, and prevents path traversal', () => {
  // Valid minimal JPEG signature
  const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const saved = saveReceiptAttachmentFile(jpegBuf, '../../evil/../../receipt.jpg');
  try {
    assert.ok(saved.storedFileName.endsWith('.jpg'));
    assert.equal(saved.originalFileName, 'receipt.jpg');
    assert.equal(saved.mimeType, 'image/jpeg');
    assert.equal(saved.sha256Hash.length, 64);
    const resolved = resolveSafeReceiptPath(saved.storedFileName);
    assert.ok(fs.existsSync(resolved));
  } finally {
    deleteReceiptAttachmentFile(saved.storedFileName);
  }

  // Reject invalid signature
  assert.throws(() => saveReceiptAttachmentFile(Buffer.from('not-an-image-at-all'), 'fake.jpg'));

  // Reject path traversal
  assert.throws(() => resolveSafeReceiptPath('../secret.txt'));
  assert.throws(() => resolveSafeReceiptPath('..\\secret.txt'));
});
