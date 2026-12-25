import {
  calculateCartSummary,
  CartItem,
  FIELD_LIMITS,
  Product,
  slugifyProductId,
} from './validation';

export const DEFAULT_STORE_ID = 'joembe-utama';
export const DEFAULT_SELLER_ID = 'admin';
export const DEFAULT_STORE_LOCATION = 'Muara Bengkal';

export interface StoreRecord {
  id: string;
  ownerId: string;
  storeName: string;
  slug: string;
  tagline: string;
  location: string;
  whatsappNumber: string;
  bankAccountInfo: string;
  freeShippingThreshold: number;
  defaultShippingFee: number;
  active: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface StoreDraftInput {
  storeName: string;
  tagline: string;
  location: string;
  whatsappNumber: string;
  bankAccountInfo: string;
  freeShippingThreshold: number;
  defaultShippingFee: number;
  active?: boolean;
}

export interface ShippingConfigLike {
  storeName: string;
  whatsappNumber: string;
  bankAccountInfo: string;
  freeShippingThreshold: number;
  defaultShippingFee: number;
}

export interface CartStoreGroup {
  storeId: string;
  storeName: string;
  sellerId: string;
  bankAccountInfo: string;
  whatsappNumber: string;
  freeShippingThreshold: number;
  defaultShippingFee: number;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  qualifiesFreeShipping: boolean;
  remainingForFreeShipping: number;
  progressPercent: number;
}

export function slugifyStoreName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, FIELD_LIMITS.storeSlugMax);
  if (base.length >= FIELD_LIMITS.storeSlugMin) return base;
  return `${base || 't'}-toko`.slice(0, FIELD_LIMITS.storeSlugMax);
}

export function hashStoreScope(storeId: string): string {
  const input = storeId.trim();
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `s${(hash >>> 0).toString(36).padStart(7, '0')}`;
}

export function buildStoreScopedProductId(
  storeId: string,
  productName: string,
  isDefaultStore = false
): string {
  const cleanSlug = slugifyProductId(productName);
  if (isDefaultStore || storeId === DEFAULT_STORE_ID) {
    return cleanSlug;
  }
  const scope = hashStoreScope(storeId);
  return `${scope}-${cleanSlug}`.slice(0, 120);
}

export function getEffectiveProductStoreId(product: Pick<Product, 'storeId'>): string {
  return product.storeId && product.storeId.trim() ? product.storeId.trim() : DEFAULT_STORE_ID;
}

export function getEffectiveProductSellerId(product: Pick<Product, 'ownerId' | 'storeId'>): string {
  if (product.ownerId && product.ownerId.trim()) return product.ownerId.trim();
  if (product.storeId && product.storeId.trim() && product.storeId !== DEFAULT_STORE_ID) {
    return product.storeId.trim();
  }
  return DEFAULT_SELLER_ID;
}

export function getEffectiveProductStoreName(
  product: Pick<Product, 'storeName' | 'storeId'>,
  storesById: Record<string, StoreRecord>,
  defaultStoreName: string
): string {
  const effectiveId = getEffectiveProductStoreId(product);
  if (effectiveId === DEFAULT_STORE_ID) return defaultStoreName;
  if (storesById[effectiveId]?.storeName) return storesById[effectiveId].storeName;
  return product.storeName?.trim() || defaultStoreName;
}

export function validateStoreDraft(input: StoreDraftInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.storeName.trim();
  const tagline = input.tagline.trim();
  const location = input.location.trim();
  const wa = input.whatsappNumber.trim();
  const bank = input.bankAccountInfo.trim();

  if (name.length < FIELD_LIMITS.storeNameMin || name.length > FIELD_LIMITS.storeNameMax) {
    errors.storeName = 'Nama toko wajib 2–80 karakter.';
  }
  if (tagline.length < FIELD_LIMITS.taglineMin || tagline.length > FIELD_LIMITS.taglineMax) {
    errors.tagline = 'Deskripsi singkat toko wajib 5–160 karakter.';
  }
  if (location.length < FIELD_LIMITS.storeLocationMin || location.length > FIELD_LIMITS.storeLocationMax) {
    errors.location = 'Lokasi toko wajib 2–100 karakter.';
  }
  if (!FIELD_LIMITS.phonePattern.test(wa)) {
    errors.whatsappNumber = 'Masukkan nomor WhatsApp yang valid (8–20 digit).';
  }
  if (bank.length > FIELD_LIMITS.bankAccountInfoMax) {
    errors.bankAccountInfo = 'Info rekening maksimal 200 karakter.';
  }
  if (
    !Number.isFinite(input.freeShippingThreshold) ||
    !Number.isInteger(Math.round(input.freeShippingThreshold)) ||
    input.freeShippingThreshold < 0 ||
    input.freeShippingThreshold > 100_000_000
  ) {
    errors.freeShippingThreshold = 'Minimal gratis ongkir harus antara Rp 0 – Rp 100.000.000.';
  }
  if (
    !Number.isFinite(input.defaultShippingFee) ||
    !Number.isInteger(Math.round(input.defaultShippingFee)) ||
    input.defaultShippingFee < 0 ||
    input.defaultShippingFee > 1_000_000
  ) {
    errors.defaultShippingFee = 'Ongkos kirim standar harus antara Rp 0 – Rp 1.000.000.';
  }
  return errors;
}

export function normalizeCartItemStore(
  item: CartItem,
  defaultStoreName: string
): CartItem {
  const storeId = item.storeId?.trim() || DEFAULT_STORE_ID;
  const sellerId =
    item.sellerId?.trim() || (storeId === DEFAULT_STORE_ID ? DEFAULT_SELLER_ID : storeId);
  const storeName = item.storeName?.trim() || defaultStoreName;
  return {
    ...item,
    storeId,
    storeName,
    sellerId,
  };
}

export function groupCartItemsByStore(
  cart: CartItem[],
  storesById: Record<string, StoreRecord>,
  defaultConfig: ShippingConfigLike
): {
  groups: CartStoreGroup[];
  itemCount: number;
  subtotal: number;
  shippingFee: number;
  total: number;
} {
  const map = new Map<string, CartItem[]>();
  for (const rawItem of cart) {
    const item = normalizeCartItemStore(rawItem, defaultConfig.storeName);
    const key = item.storeId || DEFAULT_STORE_ID;
    const list = map.get(key) || [];
    list.push(item);
    map.set(key, list);
  }

  const groups: CartStoreGroup[] = [];
  let grandItemCount = 0;
  let grandSubtotal = 0;
  let grandShippingFee = 0;

  for (const [storeId, items] of map.entries()) {
    const store = storesById[storeId];
    const isDefault = storeId === DEFAULT_STORE_ID;
    const storeName = store?.storeName || items[0]?.storeName || defaultConfig.storeName;
    const sellerId = isDefault
      ? DEFAULT_SELLER_ID
      : store?.ownerId || items[0]?.sellerId || storeId;
    const freeShippingThreshold =
      store?.freeShippingThreshold ?? defaultConfig.freeShippingThreshold;
    const defaultShippingFee =
      store?.defaultShippingFee ?? defaultConfig.defaultShippingFee;
    const bankAccountInfo =
      store?.bankAccountInfo ?? defaultConfig.bankAccountInfo;
    const whatsappNumber =
      store?.whatsappNumber ?? defaultConfig.whatsappNumber;

    const summary = calculateCartSummary(items, freeShippingThreshold, defaultShippingFee);
    grandItemCount += summary.itemCount;
    grandSubtotal += summary.subtotal;
    grandShippingFee += summary.shippingFee;

    groups.push({
      storeId,
      storeName,
      sellerId,
      bankAccountInfo,
      whatsappNumber,
      freeShippingThreshold,
      defaultShippingFee,
      items,
      itemCount: summary.itemCount,
      subtotal: summary.subtotal,
      shippingFee: summary.shippingFee,
      total: summary.total,
      qualifiesFreeShipping: summary.qualifiesFreeShipping,
      remainingForFreeShipping: summary.remainingForFreeShipping,
      progressPercent: summary.progressPercent,
    });
  }

  return {
    groups,
    itemCount: grandItemCount,
    subtotal: grandSubtotal,
    shippingFee: grandShippingFee,
    total: grandSubtotal + grandShippingFee,
  };
}
