import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getNextRotation,
  MAX_RECEIPT_SIZE_BYTES,
  validateReceiptFile,
} from './imageCapture.ts';

test('validateReceiptFile accepts supported image formats and PDFs', () => {
  const validFiles = [
    { name: 'receipt.jpg', size: 120_000, type: 'image/jpeg' },
    { name: 'bill.PNG', size: 45_000, type: 'image/png' },
    { name: 'scan.webp', size: 80_000, type: 'image/webp' },
    { name: 'camera_photo', size: 250_000, type: 'image/jpeg' },
    { name: 'invoice.pdf', size: 512_000, type: 'application/pdf' },
  ];

  for (const f of validFiles) {
    const res = validateReceiptFile(f);
    assert.equal(res.valid, true, `Expected ${f.name} (${f.type}) to be valid`);
  }
});

test('validateReceiptFile rejects empty files, oversized files, HEIC/HEIF, and unsupported formats', () => {
  const emptyRes = validateReceiptFile({ name: 'empty.jpg', size: 0, type: 'image/jpeg' });
  assert.equal(emptyRes.valid, false);
  assert.match(emptyRes.error ?? '', /empty/i);

  const oversizedRes = validateReceiptFile({
    name: 'huge.jpg',
    size: MAX_RECEIPT_SIZE_BYTES + 1,
    type: 'image/jpeg',
  });
  assert.equal(oversizedRes.valid, false);
  assert.match(oversizedRes.error ?? '', /20 MB/i);

  const heicRes = validateReceiptFile({
    name: 'IMG_1024.HEIC',
    size: 500_000,
    type: 'image/heic',
  });
  assert.equal(heicRes.valid, false);
  assert.match(heicRes.error ?? '', /HEIC\/HEIF/i);

  const gifRes = validateReceiptFile({
    name: 'anim.gif',
    size: 100_000,
    type: 'image/gif',
  });
  assert.equal(gifRes.valid, false);
  assert.match(gifRes.error ?? '', /Unsupported file format/i);
});

test('getNextRotation cycles 0 -> 90 -> 180 -> 270 -> 0', () => {
  assert.equal(getNextRotation(0), 90);
  assert.equal(getNextRotation(90), 180);
  assert.equal(getNextRotation(180), 270);
  assert.equal(getNextRotation(270), 0);
});
