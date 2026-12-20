export const ACCEPTED_RECEIPT_EXTS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.bmp',
  '.tiff',
  '.tif',
  '.webp',
  '.pdf',
] as const;

export const ACCEPTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/tiff',
]);

export const HEIC_MIME_TYPES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);

export const MAX_RECEIPT_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface FileValidationResult {
  valid: boolean;
  isPdf: boolean;
  isImage: boolean;
  normalizedMimeType: string;
  error?: string;
}

export function validateReceiptFile(file: {
  name: string;
  size: number;
  type: string;
}): FileValidationResult {
  const lowerName = (file.name || '').trim().toLowerCase();
  const lowerType = (file.type || '').trim().toLowerCase();

  if (file.size === 0) {
    return {
      valid: false,
      isPdf: false,
      isImage: false,
      normalizedMimeType: lowerType,
      error: 'Selected file is empty (0 bytes). Please capture or choose a valid bill or receipt.',
    };
  }

  if (file.size > MAX_RECEIPT_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      isPdf: false,
      isImage: false,
      normalizedMimeType: lowerType,
      error: `File size (${sizeMb} MB) exceeds the 20 MB upload limit. Please choose a smaller image or PDF.`,
    };
  }

  if (
    lowerName.endsWith('.heic') ||
    lowerName.endsWith('.heif') ||
    HEIC_MIME_TYPES.has(lowerType)
  ) {
    return {
      valid: false,
      isPdf: false,
      isImage: false,
      normalizedMimeType: lowerType,
      error:
        'HEIC/HEIF photos are not supported by the OCR engine. Please set your camera format to JPEG (Most Compatible) or upload a JPG, PNG, WEBP, or PDF file.',
    };
  }

  const hasPdfExt = lowerName.endsWith('.pdf');
  const hasPdfMime = lowerType === 'application/pdf';
  if (hasPdfExt || hasPdfMime) {
    return {
      valid: true,
      isPdf: true,
      isImage: false,
      normalizedMimeType: 'application/pdf',
    };
  }

  const hasImageExt = ACCEPTED_RECEIPT_EXTS.some(
    (ext) => ext !== '.pdf' && lowerName.endsWith(ext)
  );
  const hasImageMime = ACCEPTED_IMAGE_MIME_TYPES.has(lowerType);

  if (hasImageExt || hasImageMime) {
    let normalizedMimeType = lowerType;
    if (!ACCEPTED_IMAGE_MIME_TYPES.has(normalizedMimeType)) {
      if (lowerName.endsWith('.png')) normalizedMimeType = 'image/png';
      else if (lowerName.endsWith('.webp')) normalizedMimeType = 'image/webp';
      else if (lowerName.endsWith('.bmp')) normalizedMimeType = 'image/bmp';
      else if (lowerName.endsWith('.tif') || lowerName.endsWith('.tiff'))
        normalizedMimeType = 'image/tiff';
      else normalizedMimeType = 'image/jpeg';
    }
    return {
      valid: true,
      isPdf: false,
      isImage: true,
      normalizedMimeType,
    };
  }

  return {
    valid: false,
    isPdf: false,
    isImage: false,
    normalizedMimeType: lowerType,
    error:
      'Unsupported file format. Supported formats: JPG, PNG, WEBP, TIFF, BMP, and PDF (up to 20 MB).',
  };
}

export function detectCameraCaptureHintSupport(): boolean {
  if (typeof document === 'undefined') return false;
  const input = document.createElement('input');
  return 'capture' in input;
}

export function getNextRotation(current: RotationDegrees): RotationDegrees {
  return (((current + 90) % 360) as RotationDegrees);
}

/**
 * Generates a rotated File from the original File using an offscreen Canvas
 * so that the exact rotated pixels are sent to OCR and stored as the receipt attachment.
 */
export async function createRotatedImageFile(
  originalFile: File,
  degrees: RotationDegrees,
  targetMimeType?: string
): Promise<File> {
  if (degrees === 0) return originalFile;

  const objectUrl = URL.createObjectURL(originalFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('Failed to decode image for rotation. The file may be corrupted.'));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      throw new Error('Image dimensions could not be read.');
    }

    const swapDimensions = degrees === 90 || degrees === 270;
    const canvas = document.createElement('canvas');
    canvas.width = swapDimensions ? height : width;
    canvas.height = swapDimensions ? width : height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((degrees * Math.PI) / 180);
    ctx.drawImage(img, -width / 2, -height / 2);

    const preferredMime =
      targetMimeType === 'image/png' || targetMimeType === 'image/webp'
        ? targetMimeType
        : 'image/jpeg';

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Failed to encode rotated image.'));
        },
        preferredMime,
        0.95
      );
    });

    const ext =
      preferredMime === 'image/png'
        ? '.png'
        : preferredMime === 'image/webp'
        ? '.webp'
        : '.jpg';
    const baseName = originalFile.name.replace(/\.[^.]+$/, '') || 'captured-receipt';
    return new File([blob], `${baseName}${ext}`, {
      type: preferredMime,
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
