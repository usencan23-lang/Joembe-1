export interface CompressedProductImage {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  width: number;
  height: number;
}

export const IMAGE_KEY_PATTERN = /(photo|image|img|gambar|foto|thumb|base64|pic)/i;
export const MAX_CAPTURED_IMAGE_STR = 6_000_000; // ~4.5 MB raw binary limit per single photo
export const MAX_STORED_IMAGE_CHARS = 140_000; // Strictly below Firestore rule max 150,000 chars

/**
 * Normalizes a data URL or raw base64 image string into a valid data:image/...;base64,... URL.
 * Returns null for local device paths (/data/..., file://), HTTP URLs, or non-image strings.
 */
export function normalizeBase64Image(raw: string, keyName = ''): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Ignore local filesystem paths and regular URLs
  if (
    trimmed.startsWith('/data/') ||
    trimmed.startsWith('/storage/') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/src/') ||
    trimmed.startsWith('/assets/')
  ) {
    return null;
  }

  // Case 1: Standard data URL (e.g. data:image/jpeg;base64,...)
  const dataUrlMatch = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([\s\S]+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    const rawMime = dataUrlMatch[1].toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const base64Body = dataUrlMatch[2].replace(/\s+/g, '');
    if (base64Body.length < 32) return null;
    return `data:${mime};base64,${base64Body}`;
  }

  // Case 2: Raw base64 payload under an image-related field key
  if (IMAGE_KEY_PATTERN.test(keyName)) {
    const compact = trimmed.replace(/\s+/g, '');
    if (compact.length < 64) return null;
    if (compact.startsWith('/9j/')) return `data:image/jpeg;base64,${compact}`;
    if (compact.startsWith('iVBORw0KGgo')) return `data:image/png;base64,${compact}`;
    if (compact.startsWith('UklGR')) return `data:image/webp;base64,${compact}`;
    if (compact.startsWith('R0lGOD')) return `data:image/gif;base64,${compact}`;
  }

  return null;
}

/**
 * Checks if a string looks like an unreadable device-local file path (e.g. Android KasirToko photoPath).
 */
export function isLocalDevicePath(raw: string): boolean {
  const trimmed = raw.trim();
  return (
    trimmed.startsWith('/data/') ||
    trimmed.startsWith('/storage/') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://')
  );
}

/**
 * Estimates decoded byte length of a base64 data URL.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.max(0, Math.floor((b64Len * 3) / 4));
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = src;
  });
}

function fitDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDimension: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(naturalWidth));
  const safeH = Math.max(1, Math.round(naturalHeight));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxDimension) {
    return { width: safeW, height: safeH };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Compresses an embedded base64 product image in the browser using Canvas
 * so it stays crisp on cards and strictly fits under Firestore document limits.
 */
export async function compressImageDataUrl(
  rawDataUrl: string,
  options?: { maxDimension?: number; maxChars?: number }
): Promise<CompressedProductImage | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  const maxChars = options?.maxChars ?? MAX_STORED_IMAGE_CHARS;
  const initialMaxDim = options?.maxDimension ?? 480;

  let img: HTMLImageElement;
  try {
    img = await loadImageElement(rawDataUrl);
  } catch {
    return null;
  }

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: initialMaxDim, quality: 0.72 },
    { maxDim: initialMaxDim, quality: 0.58 },
    { maxDim: 380, quality: 0.55 },
    { maxDim: 300, quality: 0.48 },
    { maxDim: 220, quality: 0.42 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  for (const attempt of attempts) {
    const { width, height } = fitDimensions(img.naturalWidth, img.naturalHeight, attempt.maxDim);
    canvas.width = width;
    canvas.height = height;
    // White background prevents transparent PNGs from turning black in JPEG output
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
    if (dataUrl.length <= maxChars && dataUrl.startsWith('data:image/jpeg;base64,')) {
      return {
        dataUrl,
        mimeType: 'image/jpeg',
        width,
        height,
      };
    }
  }

  return null;
}
