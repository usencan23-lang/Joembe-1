import {
  CompressedProductImage,
  compressImageDataUrl,
  IMAGE_KEY_PATTERN,
  isLocalDevicePath,
  MAX_CAPTURED_IMAGE_STR,
  normalizeBase64Image,
} from './imageCompress';
import {
  FIELD_LIMITS,
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
  slugifyProductId,
  validateProductDraft,
} from './validation';

export interface ImportableProduct {
  id: string;
  name: string;
  category: ProductCategory;
  description: string;
  material: string;
  price: number;
  stock: number;
  imageUrl: string;
  photo?: CompressedProductImage;
  variants: string[];
  featured: boolean;
  active: boolean;
}

export interface ImportRowError {
  row: number;
  name: string;
  messages: string[];
}

export interface JsonImportResult {
  totalFound: number;
  validItems: ImportableProduct[];
  errors: ImportRowError[];
  formatError?: string;
  detectedSource?: string;
  extractedImagesCount?: number;
  strippedImagesCount?: number;
  skippedLocalImagesCount?: number;
  mergedDuplicatesCount?: number;
}

export const MAX_IMPORT_ITEMS = 2000;
const ARRAY_WRAPPER_KEYS = new Set(['products', 'produk', 'items', 'data']);

/**
 * Normalizes a product name for case-insensitive, whitespace-tolerant matching.
 */
export function normalizeProductNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Merges an incoming duplicate product row into an existing row (update semantics,
 * preserving existing photo/imageUrl/featured when the newer row omits them).
 */
export function mergeImportableProduct(
  previous: ImportableProduct,
  incoming: ImportableProduct
): ImportableProduct {
  return {
    ...previous,
    name: incoming.name || previous.name,
    category: incoming.category || previous.category,
    description: incoming.description || previous.description,
    material: incoming.material || previous.material,
    price: Number.isFinite(incoming.price) ? incoming.price : previous.price,
    stock: Number.isFinite(incoming.stock) ? incoming.stock : previous.stock,
    imageUrl: incoming.imageUrl || previous.imageUrl,
    photo: incoming.photo || previous.photo,
    variants: incoming.variants.length > 0 ? incoming.variants : previous.variants,
    featured: previous.featured || incoming.featured,
    active: incoming.active,
  };
}

export interface ProductImportMatch {
  item: ImportableProduct;
  targetId: string;
  action: 'create' | 'update';
  existing?: Product;
}

/**
 * Matches imported products against existing catalog products by ID first, then by
 * normalized product name so re-imports update the existing record instead of duplicating it.
 */
export function resolveProductMatches(
  items: ImportableProduct[],
  existingProducts: Product[],
  storeScope?: { storeId: string; isDefaultStore?: boolean }
): {
  matches: ProductImportMatch[];
  createCount: number;
  updateCount: number;
} {
  const byId = new Map<string, Product>();
  const byName = new Map<string, Product>();

  let scopedPrefix = '';
  if (storeScope && !storeScope.isDefaultStore && storeScope.storeId !== 'joembe-utama') {
    const input = storeScope.storeId.trim();
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    scopedPrefix = `s${(hash >>> 0).toString(36).padStart(7, '0')}`;
  }

  for (const prod of existingProducts) {
    if (storeScope) {
      const prodStoreId = prod.storeId && prod.storeId.trim() ? prod.storeId.trim() : 'joembe-utama';
      if (prodStoreId !== storeScope.storeId) continue;
    }
    byId.set(prod.id, prod);
    const key = normalizeProductNameKey(prod.name);
    if (key && !byName.has(key)) {
      byName.set(key, prod);
    }
  }

  let createCount = 0;
  let updateCount = 0;
  const matches: ProductImportMatch[] = items.map((item) => {
    const namespacedId =
      scopedPrefix && !item.id.startsWith(`${scopedPrefix}-`)
        ? `${scopedPrefix}-${item.id}`.slice(0, 120)
        : item.id;
    const matched =
      byId.get(namespacedId) ||
      byId.get(item.id) ||
      byName.get(normalizeProductNameKey(item.name));
    if (matched) {
      updateCount += 1;
      return {
        item,
        targetId: matched.id,
        action: 'update',
        existing: matched,
      };
    }
    createCount += 1;
    return {
      item,
      targetId: namespacedId,
      action: 'create',
    };
  });

  return { matches, createCount, updateCount };
}

const IMAGE_PRIORITY_KEYS = [
  'photoBase64',
  'imageBase64',
  'photoData',
  'imageData',
  'imageUrl',
  'photoUrl',
  'photo',
  'image',
  'gambar',
  'foto',
  'img',
  'thumb',
  'thumbnail',
  'photoPath',
];

function extractRawBase64ImageFromRecord(record: Record<string, unknown>): {
  rawDataUrl: string | null;
  hadLocalPath: boolean;
} {
  let hadLocalPath = false;
  for (const key of IMAGE_PRIORITY_KEYS) {
    const val = record[key];
    if (typeof val !== 'string' || !val.trim()) continue;
    const normalized = normalizeBase64Image(val, key);
    if (normalized) return { rawDataUrl: normalized, hadLocalPath: false };
    if (isLocalDevicePath(val)) hadLocalPath = true;
  }
  // Fallback scan for any other field holding a data:image/ URL or base64 image under an image-like key
  for (const [key, val] of Object.entries(record)) {
    if (typeof val !== 'string' || !val.trim()) continue;
    const normalized = normalizeBase64Image(val, key);
    if (normalized) return { rawDataUrl: normalized, hadLocalPath: false };
    if (IMAGE_KEY_PATTERN.test(key) && isLocalDevicePath(val)) hadLocalPath = true;
  }
  return { rawDataUrl: null, hadLocalPath };
}

function readFirstValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in record && record[key] !== undefined && record[key] !== null) {
      return record[key];
    }
  }
  return undefined;
}

function parseBoolean(value: unknown, defaultValue: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === 'ya' || normalized === '1') return true;
    if (normalized === 'false' || normalized === 'tidak' || normalized === '0') return false;
  }
  return defaultValue;
}

function parseInteger(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : Number.NaN;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/[Rp.\s]/gi, '').replace(',', '.');
    if (!cleaned) return Number.NaN;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? Math.round(parsed) : Number.NaN;
  }
  return Number.NaN;
}

function parseVariants(value: unknown, fallbackUnit: string): string[] {
  if (Array.isArray(value)) {
    const list = value
      .map((item) => String(item ?? '').trim().slice(0, FIELD_LIMITS.variantMax))
      .filter(Boolean);
    if (list.length > 0) return list.slice(0, FIELD_LIMITS.productVariantsMax);
  }
  if (typeof value === 'string') {
    const list = value
      .split(',')
      .map((item) => item.trim().slice(0, FIELD_LIMITS.variantMax))
      .filter(Boolean);
    if (list.length > 0) return list.slice(0, FIELD_LIMITS.productVariantsMax);
  }
  if (fallbackUnit) return [fallbackUnit.slice(0, FIELD_LIMITS.variantMax)];
  return ['Standar'];
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Skip device-local Android/iOS paths (e.g. KasirToko photoPath "/data/...") and oversized base64
  if (
    trimmed.startsWith('/data/') ||
    trimmed.startsWith('/storage/') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('data:') ||
    trimmed.length > FIELD_LIMITS.productImageUrlMax
  ) {
    return '';
  }
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/src/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeId(rawId: unknown, fallbackName: string, rowIndex: number): string {
  if (typeof rawId === 'string') {
    const trimmed = rawId.trim();
    if (trimmed && FIELD_LIMITS.idPattern.test(trimmed) && trimmed.length <= 128) {
      return trimmed;
    }
  }
  const slug = slugifyProductId(fallbackName);
  return `${slug}-${rowIndex}`;
}

function normalizeRecord(
  entry: unknown,
  row: number,
  seenIds: Set<string>,
  detectedSource?: string
): { item?: ImportableProduct; error?: ImportRowError } {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return {
      error: {
        row,
        name: `Baris ${row}`,
        messages: ['Setiap item produk harus berupa objek JSON { ... }.'],
      },
    };
  }

  const record = entry as Record<string, unknown>;
  const isPosFormat =
    detectedSource === 'KasirToko' ||
    'sellPrice' in record ||
    'costPrice' in record ||
    'minStock' in record ||
    'barcode' in record;

  const rawName = readFirstValue(record, ['name', 'nama', 'namaProduk', 'title', 'judul']);
  const rawCategory = readFirstValue(record, ['category', 'kategori']);
  const rawDescription = readFirstValue(record, ['description', 'deskripsi', 'desc']);
  const rawMaterial = readFirstValue(record, ['material', 'bahan', 'origin', 'asal']);
  const rawPrice = readFirstValue(record, [
    'sellPrice',
    'price',
    'hargaJual',
    'harga_jual',
    'sellingPrice',
    'harga',
  ]);
  const rawStock = readFirstValue(record, ['stock', 'stok', 'qty', 'jumlah']);
  const rawUnit = readFirstValue(record, ['unit', 'satuan']);
  const rawBarcode = readFirstValue(record, ['barcode', 'kode', 'sku']);
  const rawImageUrl = readFirstValue(record, ['imageUrl', 'photoUrl', 'image', 'gambar', 'foto']);
  const rawVariants = readFirstValue(record, ['variants', 'varian', 'variant']);
  const rawFeatured = readFirstValue(record, ['featured', 'unggulan']);
  const rawActive = readFirstValue(record, ['active', 'aktif']);
  const rawId = readFirstValue(record, ['id', 'sku', 'barcode']);

  const name = typeof rawName === 'string' ? rawName.trim() : '';
  const unit = typeof rawUnit === 'string' ? rawUnit.trim() : '';
  const barcode = typeof rawBarcode === 'string' ? rawBarcode.trim() : '';
  const categoryRaw = typeof rawCategory === 'string' ? rawCategory.trim() : '';
  const category = (categoryRaw || (isPosFormat ? 'Umum' : '')).slice(0, FIELD_LIMITS.categoryMax);

  let description = typeof rawDescription === 'string' ? rawDescription.trim() : '';
  if (!description && isPosFormat && name) {
    const parts = [name];
    if (barcode) parts.push(`kode ${barcode}`);
    if (unit) parts.push(`satuan ${unit}`);
    if (category) parts.push(`kategori ${category}`);
    description = `Produk ${parts.join(', ')}.`;
  }
  if (description.length > FIELD_LIMITS.productDescriptionMax) {
    description = description.slice(0, FIELD_LIMITS.productDescriptionMax);
  }

  let material = typeof rawMaterial === 'string' ? rawMaterial.trim() : '';
  if (!material && isPosFormat) {
    if (unit) material = `Satuan ${unit}`;
    else if (barcode) material = `Kode ${barcode}`;
    else if (category) material = category;
  }
  if (material.length > FIELD_LIMITS.productMaterialMax) {
    material = material.slice(0, FIELD_LIMITS.productMaterialMax);
  }

  const price = rawPrice === undefined ? Number.NaN : parseInteger(rawPrice);
  const stock = rawStock === undefined ? 0 : parseInteger(rawStock);
  const imageUrl = sanitizeImageUrl(rawImageUrl);
  const variants = rawVariants !== undefined || isPosFormat ? parseVariants(rawVariants, unit) : [];
  const featured = parseBoolean(rawFeatured, false);
  const active = parseBoolean(rawActive, true);

  const fieldErrors = validateProductDraft({
    name,
    category,
    description,
    material,
    price,
    stock,
    imageUrl,
    variants,
  });

  const messages = Object.values(fieldErrors);
  if (messages.length > 0) {
    return {
      error: {
        row,
        name: name || `Baris ${row}`,
        messages,
      },
    };
  }

  let id = sanitizeId(rawId, name, row);
  if (seenIds.has(id)) {
    let suffix = 2;
    while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  seenIds.add(id);

  return {
    item: {
      id,
      name,
      category,
      description,
      material,
      price: Math.round(price),
      stock: Math.round(stock),
      imageUrl,
      variants: variants.slice(0, FIELD_LIMITS.productVariantsMax),
      featured,
      active,
    },
  };
}

export function parseProductsJson(rawText: string): JsonImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      totalFound: 0,
      validItems: [],
      errors: [],
      formatError: 'File JSON kosong. Unggah atau tempel data array produk JSON yang valid.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      totalFound: 0,
      validItems: [],
      errors: [],
      formatError: 'Format JSON tidak valid. Periksa tanda kutip, koma, dan kurung kurawal pada file Anda.',
    };
  }

  let records: unknown[] | null = null;
  let detectedSource: string | undefined;
  if (Array.isArray(parsed)) {
    records = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.app === 'string' && obj.app.trim()) {
      detectedSource = obj.app.trim();
    }
    if (Array.isArray(obj.products)) records = obj.products;
    else if (Array.isArray(obj.produk)) records = obj.produk;
    else if (Array.isArray(obj.items)) records = obj.items;
    else if (Array.isArray(obj.data)) records = obj.data;
  }

  if (!records) {
    return {
      totalFound: 0,
      validItems: [],
      errors: [],
      formatError:
        'Struktur JSON harus berupa array produk [...] atau objek dengan properti "products" / "produk" / "items" / "data".',
    };
  }

  if (records.length === 0) {
    return {
      totalFound: 0,
      validItems: [],
      errors: [],
      formatError: 'Daftar produk di dalam file JSON kosong (0 item).',
    };
  }

  if (records.length > MAX_IMPORT_ITEMS) {
    return {
      totalFound: records.length,
      validItems: [],
      errors: [],
      formatError: `Maksimal ${MAX_IMPORT_ITEMS} produk per sekali import agar proses penyimpanan tetap aman dan cepat.`,
    };
  }

  const validItems: ImportableProduct[] = [];
  const validIndexByName = new Map<string, number>();
  const errors: ImportRowError[] = [];
  const seenIds = new Set<string>();
  let skippedLocalImagesCount = 0;
  let mergedDuplicatesCount = 0;

  records.forEach((entry, index) => {
    const { item, error } = normalizeRecord(entry, index + 1, seenIds, detectedSource);
    if (item) {
      const nameKey = normalizeProductNameKey(item.name);
      const existingIdx = validIndexByName.get(nameKey);
      if (existingIdx !== undefined) {
        validItems[existingIdx] = mergeImportableProduct(validItems[existingIdx], item);
        mergedDuplicatesCount += 1;
        return;
      }
      if (entry && typeof entry === 'object' && !Array.isArray(entry) && !item.imageUrl) {
        const { hadLocalPath } = extractRawBase64ImageFromRecord(entry as Record<string, unknown>);
        if (hadLocalPath) skippedLocalImagesCount += 1;
      }
      validIndexByName.set(nameKey, validItems.length);
      validItems.push(item);
    } else if (error) {
      errors.push(error);
    }
  });

  return {
    totalFound: records.length,
    validItems,
    errors,
    detectedSource,
    skippedLocalImagesCount,
    mergedDuplicatesCount,
  };
}

/**
 * Memory-safe streaming JSON extractor for very large files (e.g. 10MB - 100MB+ POS backups).
 * Reads bytes incrementally via File.stream(), extracts each product field-by-field, and
 * compresses at most one embedded base64 photo at a time so mobile RAM stays low.
 */
export async function parseProductsFromChunks(
  chunks: AsyncIterable<string>,
  options?: {
    totalBytes?: number;
    onProgress?: (percent: number) => void;
    onCompressImage?: (rawDataUrl: string, keyName: string) => Promise<CompressedProductImage | null>;
  }
): Promise<JsonImportResult> {
  const validItems: ImportableProduct[] = [];
  const validIndexByName = new Map<string, number>();
  const errors: ImportRowError[] = [];
  const seenIds = new Set<string>();
  let totalFound = 0;
  let bytesRead = 0;
  let detectedSource: string | undefined;
  let extractedImagesCount = 0;
  let strippedImagesCount = 0;
  let skippedLocalImagesCount = 0;
  let mergedDuplicatesCount = 0;

  const MAX_CAPTURED_STR = 1500;
  const MAX_CAPTURED_NESTED = 2000;
  const MAX_CAPTURED_PRIM = 64;

  // Lightweight streaming lexer state
  type Mode =
    | 'root'
    | 'rootObjectKey'
    | 'rootObjectWaitColon'
    | 'rootObjectValue'
    | 'skipNested'
    | 'skipPrimitive'
    | 'inProductsArray'
    | 'productKey'
    | 'productColon'
    | 'productValue'
    | 'productPrimitive'
    | 'productNested'
    | 'productAfterValue'
    | 'done';

  let mode: Mode = 'root';
  let inString = false;
  let escape = false;
  let strBuf = '';
  let capturingKey = false;
  let currentRootKey = '';
  let skipDepth = 0;
  let capturingAppName = false;
  let appNameBuf = '';

  // Field-by-field streaming state for ONE product object (only ONE image held at a time!)
  let currentProduct: Record<string, unknown> = {};
  let pKey = '';
  let pValBuf = '';
  let pValTruncated = false;
  let pNestedDepth = 0;
  let pCapturingProductStr = false;
  let pCapturingProductKey = false;
  let pCurrentRawImage: string | null = null;
  let pCurrentImageKey = '';
  let pProductHadLocalPath = false;
  let pProductHadOversizedImage = false;
  let pIsImageKey = false;

  const storeProductField = (key: string, val: unknown, wasTruncated = false) => {
    if (!key) return;
    if (typeof val === 'string') {
      if (wasTruncated) {
        if (IMAGE_KEY_PATTERN.test(key) || val.startsWith('data:image/')) {
          pProductHadOversizedImage = true;
        }
        return;
      }
      if (!pCurrentRawImage) {
        const normalized = normalizeBase64Image(val, key);
        if (normalized) {
          pCurrentRawImage = normalized;
          pCurrentImageKey = key;
          // Do not keep raw base64 string inside currentProduct
          currentProduct[key] = '';
          return;
        }
      }
      if (isLocalDevicePath(val) && IMAGE_KEY_PATTERN.test(key)) {
        pProductHadLocalPath = true;
        currentProduct[key] = '';
        return;
      }
    } else if (wasTruncated) {
      if (IMAGE_KEY_PATTERN.test(key)) pProductHadOversizedImage = true;
      return;
    }
    currentProduct[key] = val;
  };

  const commitProductPrimitive = () => {
    const raw = pValBuf.trim();
    if (raw === 'true') storeProductField(pKey, true);
    else if (raw === 'false') storeProductField(pKey, false);
    else if (raw === 'null' || raw === '') storeProductField(pKey, null);
    else {
      const num = Number(raw);
      storeProductField(pKey, Number.isFinite(num) ? num : raw);
    }
    pValBuf = '';
    pValTruncated = false;
  };

  const flushProduct = async () => {
    totalFound += 1;
    if (totalFound > MAX_IMPORT_ITEMS) {
      mode = 'done';
      currentProduct = {};
      pCurrentRawImage = null;
      return;
    }

    const rawImageToProcess = pCurrentRawImage;
    const rawImageKey = pCurrentImageKey;
    const hadLocalPath = pProductHadLocalPath;
    const hadOversizedImage = pProductHadOversizedImage;

    // Immediately clear raw references so GC can release multi-MB strings right after compression
    pCurrentRawImage = null;
    pCurrentImageKey = '';
    pProductHadLocalPath = false;
    pProductHadOversizedImage = false;

    const { item, error } = normalizeRecord(currentProduct, totalFound, seenIds, detectedSource);
    currentProduct = {};
    pKey = '';
    pValBuf = '';
    pValTruncated = false;
    pIsImageKey = false;
    mode = 'inProductsArray';

    if (item) {
      if (rawImageToProcess && !item.imageUrl) {
        if (options?.onCompressImage) {
          const compressed = await options.onCompressImage(rawImageToProcess, rawImageKey);
          if (compressed) {
            item.photo = compressed;
            extractedImagesCount += 1;
          } else {
            strippedImagesCount += 1;
          }
          // Yield to event loop so mobile UI progress bar stays responsive
          await new Promise((resolve) => setTimeout(resolve, 0));
        } else {
          // Non-browser context (unit tests): keep track without requiring DOM Canvas
          strippedImagesCount += 1;
        }
      } else if (hadOversizedImage && !item.imageUrl) {
        strippedImagesCount += 1;
      } else if (hadLocalPath && !item.imageUrl) {
        skippedLocalImagesCount += 1;
      }

      const nameKey = normalizeProductNameKey(item.name);
      const existingIdx = validIndexByName.get(nameKey);
      if (existingIdx !== undefined) {
        const hadPrevPhoto = Boolean(validItems[existingIdx].photo);
        validItems[existingIdx] = mergeImportableProduct(validItems[existingIdx], item);
        if (hadPrevPhoto && item.photo && extractedImagesCount > 0) {
          // Count unique product photos rather than overwriting the same product twice
          extractedImagesCount -= 1;
        }
        mergedDuplicatesCount += 1;
      } else {
        validIndexByName.set(nameKey, validItems.length);
        validItems.push(item);
      }
    } else if (error) {
      errors.push(error);
    }
  };

  for await (const chunk of chunks) {
    bytesRead += chunk.length;
    if (options?.onProgress && options.totalBytes && options.totalBytes > 0) {
      options.onProgress(Math.min(99, Math.round((bytesRead / options.totalBytes) * 100)));
    }

    for (let i = 0; i < chunk.length; i += 1) {
      if (mode === 'done') break;
      const ch = chunk[i];

      if (inString) {
        if (escape) {
          escape = false;
          const decoded =
            ch === 'n' ? '\n' : ch === 'r' ? '\r' : ch === 't' ? '\t' : ch;
          if (capturingKey && strBuf.length < 64) strBuf += decoded;
          else if (capturingAppName && appNameBuf.length < 64) appNameBuf += decoded;
          else if (pCapturingProductKey && pKey.length < 64) pKey += decoded;
          else if (pCapturingProductStr) {
            const cap =
              pIsImageKey && !pCurrentRawImage ? MAX_CAPTURED_IMAGE_STR : MAX_CAPTURED_STR;
            if (pValBuf.length < cap) pValBuf += decoded;
            else pValTruncated = true;
          } else if (mode === 'productNested') {
            if (pValBuf.length < MAX_CAPTURED_NESTED) pValBuf += '\\' + ch;
            else pValTruncated = true;
          }
          continue;
        }
        if (ch === '\\') {
          escape = true;
          continue;
        }
        if (ch === '"') {
          inString = false;
          if (capturingKey) {
            currentRootKey = strBuf;
            capturingKey = false;
            mode = 'rootObjectWaitColon';
          } else if (capturingAppName) {
            if (appNameBuf.trim()) detectedSource = appNameBuf.trim();
            capturingAppName = false;
            mode = 'rootObjectKey';
          } else if (pCapturingProductKey) {
            pCapturingProductKey = false;
            pIsImageKey = IMAGE_KEY_PATTERN.test(pKey);
            mode = 'productColon';
          } else if (pCapturingProductStr) {
            pCapturingProductStr = false;
            storeProductField(pKey, pValBuf, pValTruncated);
            pValBuf = '';
            pValTruncated = false;
            mode = 'productAfterValue';
          } else if (mode === 'productNested') {
            if (pValBuf.length < MAX_CAPTURED_NESTED) pValBuf += ch;
            else pValTruncated = true;
          }
          continue;
        }

        // Normal string character
        if (capturingKey) {
          if (strBuf.length < 64) strBuf += ch;
        } else if (capturingAppName) {
          if (appNameBuf.length < 64) appNameBuf += ch;
        } else if (pCapturingProductKey) {
          if (pKey.length < 64) pKey += ch;
        } else if (pCapturingProductStr) {
          // Promote capture cap if a non-standard key starts with "data:image/"
          const startsLikeDataImage =
            !pIsImageKey &&
            !pCurrentRawImage &&
            pValBuf.length >= 11 &&
            pValBuf.startsWith('data:image/');
          if (startsLikeDataImage) pIsImageKey = true;

          const cap =
            pIsImageKey && !pCurrentRawImage ? MAX_CAPTURED_IMAGE_STR : MAX_CAPTURED_STR;
          if (pValBuf.length < cap) pValBuf += ch;
          else pValTruncated = true;
        } else if (mode === 'productNested') {
          if (pValBuf.length < MAX_CAPTURED_NESTED) pValBuf += ch;
          else pValTruncated = true;
        }
        continue;
      }

      if (mode === 'skipNested') {
        if (ch === '"') inString = true;
        else if (ch === '{' || ch === '[') skipDepth += 1;
        else if (ch === '}' || ch === ']') {
          skipDepth -= 1;
          if (skipDepth === 0) mode = 'rootObjectKey';
        }
        continue;
      }

      if (mode === 'skipPrimitive') {
        if (ch === ',') mode = 'rootObjectKey';
        else if (ch === '}') mode = 'done';
        continue;
      }

      if (mode === 'productNested') {
        if (pValBuf.length < MAX_CAPTURED_NESTED) pValBuf += ch;
        else pValTruncated = true;

        if (ch === '"') {
          inString = true;
        } else if (ch === '{' || ch === '[') {
          pNestedDepth += 1;
        } else if (ch === '}' || ch === ']') {
          pNestedDepth -= 1;
          if (pNestedDepth === 0) {
            if (!pValTruncated) {
              try {
                storeProductField(pKey, JSON.parse(pValBuf));
              } catch {
                // ignore malformed nested field
              }
            } else if (IMAGE_KEY_PATTERN.test(pKey)) {
              pProductHadOversizedImage = true;
            }
            pValBuf = '';
            pValTruncated = false;
            mode = 'productAfterValue';
          }
        }
        continue;
      }

      if (mode === 'productKey') {
        if (ch === '"') {
          inString = true;
          pCapturingProductKey = true;
          pKey = '';
          pIsImageKey = false;
        } else if (ch === '}') {
          await flushProduct();
        }
        continue;
      }

      if (mode === 'productColon') {
        if (ch === ':') mode = 'productValue';
        continue;
      }

      if (mode === 'productValue') {
        if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') continue;
        pValBuf = '';
        pValTruncated = false;
        if (ch === '"') {
          inString = true;
          pCapturingProductStr = true;
        } else if (ch === '{' || ch === '[') {
          pNestedDepth = 1;
          pValBuf = ch;
          mode = 'productNested';
        } else if (ch === ',') {
          mode = 'productKey';
        } else if (ch === '}') {
          await flushProduct();
        } else {
          pValBuf = ch;
          mode = 'productPrimitive';
        }
        continue;
      }

      if (mode === 'productPrimitive') {
        if (ch === ',') {
          commitProductPrimitive();
          mode = 'productKey';
        } else if (ch === '}') {
          commitProductPrimitive();
          await flushProduct();
        } else if (pValBuf.length < MAX_CAPTURED_PRIM) {
          pValBuf += ch;
        }
        continue;
      }

      if (mode === 'productAfterValue') {
        if (ch === ',') mode = 'productKey';
        else if (ch === '}') await flushProduct();
        continue;
      }

      if (mode === 'root') {
        if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') continue;
        if (ch === '[') {
          mode = 'inProductsArray';
        } else if (ch === '{') {
          mode = 'rootObjectKey';
        } else {
          return {
            totalFound: 0,
            validItems: [],
            errors: [],
            formatError: 'Format JSON tidak valid. File harus diawali dengan "[" atau "{".',
          };
        }
      } else if (mode === 'rootObjectKey') {
        if (ch === '"') {
          inString = true;
          capturingKey = true;
          strBuf = '';
        } else if (ch === '}') {
          mode = 'done';
        }
      } else if (mode === 'rootObjectWaitColon') {
        if (ch === ':') {
          mode = 'rootObjectValue';
        }
      } else if (mode === 'rootObjectValue') {
        if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') continue;
        if (ARRAY_WRAPPER_KEYS.has(currentRootKey) && ch === '[') {
          mode = 'inProductsArray';
        } else if (currentRootKey === 'app' && ch === '"') {
          inString = true;
          capturingAppName = true;
          appNameBuf = '';
        } else if (ch === '"') {
          inString = true;
          mode = 'rootObjectKey';
        } else if (ch === '{' || ch === '[') {
          skipDepth = 1;
          mode = 'skipNested';
        } else if (ch === ',') {
          mode = 'rootObjectKey';
        } else if (ch === '}') {
          mode = 'done';
        } else {
          mode = 'skipPrimitive';
        }
      } else if (mode === 'inProductsArray') {
        if (ch === '{') {
          currentProduct = {};
          pKey = '';
          pValBuf = '';
          pValTruncated = false;
          pIsImageKey = false;
          pCurrentRawImage = null;
          pCurrentImageKey = '';
          pProductHadLocalPath = false;
          pProductHadOversizedImage = false;
          mode = 'productKey';
        } else if (ch === ']') {
          mode = 'done';
        }
      }
    }
    if (mode === 'done') break;
  }

  options?.onProgress?.(100);

  if (totalFound > MAX_IMPORT_ITEMS) {
    return {
      totalFound,
      validItems: [],
      errors: [],
      formatError: `File berisi lebih dari ${MAX_IMPORT_ITEMS} produk. Bagi file menjadi beberapa bagian agar proses penyimpanan tetap aman.`,
    };
  }

  if (totalFound === 0) {
    return {
      totalFound: 0,
      validItems: [],
      errors: [],
      formatError:
        'Tidak ditemukan daftar produk di dalam file JSON. Pastikan file memiliki array [...] atau properti "products" / "produk" / "items" / "data".',
    };
  }

  return {
    totalFound,
    validItems,
    errors,
    detectedSource,
    extractedImagesCount,
    strippedImagesCount,
    skippedLocalImagesCount,
    mergedDuplicatesCount,
  };
}

/**
 * Extracts and compresses embedded base64 images from a small JSON string (<= 2 MB)
 * so pasted JSON and small files also turn embedded photos into product images.
 */
export async function parseProductsJsonWithImages(
  rawText: string,
  onProgress?: (percent: number) => void
): Promise<JsonImportResult> {
  const result = parseProductsJson(rawText);
  if (result.formatError || result.validItems.length === 0) {
    onProgress?.(100);
    return result;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    onProgress?.(100);
    return result;
  }

  let records: unknown[] = [];
  if (Array.isArray(parsed)) records = parsed;
  else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.products)) records = obj.products;
    else if (Array.isArray(obj.produk)) records = obj.produk;
    else if (Array.isArray(obj.items)) records = obj.items;
    else if (Array.isArray(obj.data)) records = obj.data;
  }

  let extractedImagesCount = 0;
  let strippedImagesCount = 0;
  let skippedLocalImagesCount = 0;

  // Match valid items back to raw records using normalized product name (handles merged duplicates!)
  const rawByName = new Map<string, Record<string, unknown>>();
  const tempSeen = new Set<string>();
  records.forEach((entry, idx) => {
    const check = normalizeRecord(entry, idx + 1, tempSeen, result.detectedSource);
    if (check.item && entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const nameKey = normalizeProductNameKey(check.item.name);
      const rec = entry as Record<string, unknown>;
      const prev = rawByName.get(nameKey);
      if (!prev) {
        rawByName.set(nameKey, rec);
      } else {
        // Keep the latest record that actually carries an embedded base64 photo
        const incomingHasImg = Boolean(extractRawBase64ImageFromRecord(rec).rawDataUrl);
        if (incomingHasImg) rawByName.set(nameKey, rec);
      }
    }
  });

  for (let i = 0; i < result.validItems.length; i += 1) {
    const item = result.validItems[i];
    const record = rawByName.get(normalizeProductNameKey(item.name));
    if (record && !item.imageUrl) {
      const { rawDataUrl, hadLocalPath } = extractRawBase64ImageFromRecord(record);
      if (rawDataUrl) {
        const compressed = await compressImageDataUrl(rawDataUrl);
        if (compressed) {
          item.photo = compressed;
          extractedImagesCount += 1;
        } else {
          strippedImagesCount += 1;
        }
      } else if (hadLocalPath) {
        skippedLocalImagesCount += 1;
      }
    }
    onProgress?.(Math.min(100, Math.round(((i + 1) / result.validItems.length) * 100)));
  }

  return {
    ...result,
    extractedImagesCount,
    strippedImagesCount,
    skippedLocalImagesCount,
  };
}

export async function parseProductsFromFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<JsonImportResult> {
  // Fast path for normal files under 2 MB (still extracts & compresses embedded photos!)
  if (file.size <= 2 * 1024 * 1024) {
    const text = await file.text();
    return parseProductsJsonWithImages(text, onProgress);
  }

  // Memory-safe streaming path for large files (2 MB - 100 MB+)
  if (typeof file.stream === 'function') {
    const stream = file.stream();
    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8');

    async function* textChunks(): AsyncGenerator<string> {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            yield decoder.decode(value, { stream: true });
          }
        }
        const tail = decoder.decode();
        if (tail) yield tail;
      } finally {
        reader.releaseLock();
      }
    }

    return parseProductsFromChunks(textChunks(), {
      totalBytes: file.size,
      onProgress,
      onCompressImage: (rawDataUrl) => compressImageDataUrl(rawDataUrl),
    });
  }

  // Fallback if ReadableStream not supported
  const text = await file.text();
  return parseProductsJsonWithImages(text, onProgress);
}

export function generateSampleProductsJson(): string {
  const sample = [
    {
      id: 'teko-keramik-minimalis',
      name: 'Teko Keramik Minimalis 450ml',
      category: PRODUCT_CATEGORIES[1],
      material: 'Stoneware Bandung',
      price: 295000,
      stock: 15,
      imageUrl: '',
      variants: ['Putih Tulang', 'Abu Arang'],
      description: 'Teko seduh teh dan kopi buatan tangan berkapasitas 450 ml dengan gagang ergonomis.',
      featured: false,
      active: true,
    },
    {
      id: 'diffuser-minyak-atsiri-sereh',
      name: 'Diffuser Ruangan Sereh & Kayu Putih',
      category: PRODUCT_CATEGORIES[3],
      material: 'Minyak Atsiri Lokal 100ml',
      price: 165000,
      stock: 20,
      imageUrl: '',
      variants: ['100 ml', '200 ml'],
      description: 'Pengharum ruangan reed diffuser berbahan minyak atsiri alami dengan aroma segar menenangkan.',
      featured: true,
      active: true,
    },
  ];
  return JSON.stringify(sample, null, 2);
}

export function exportProductsToJson(products: Product[]): string {
  const clean = products.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    material: p.material,
    price: Math.round(p.price),
    stock: Math.round(p.stock),
    imageUrl: p.imageUrl,
    variants: p.variants,
    description: p.description,
    featured: p.featured,
    active: p.active,
  }));
  return JSON.stringify(clean, null, 2);
}
