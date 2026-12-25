export const PRODUCT_CATEGORIES = [
  'Keramik',
  'Kopi & Teh',
  'Tas & Kulit',
  'Aroma',
  'Kayu & Rumah',
] as const;

export type ProductCategory = string;

export const PAYMENT_METHODS = ['COD', 'Transfer Bank'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ORDER_STATUSES = [
  'Menunggu Konfirmasi',
  'Diproses',
  'Dikirim',
  'Selesai',
  'Dibatalkan',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// Verbatim constraints synchronized with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  orderNumberPattern: /^KRS-[A-Z0-9]{6,10}$/,
  phonePattern: /^[0-9+\-\s]{8,20}$/,
  postalCodePattern: /^[0-9]{5}$/,
  productNameMin: 2,
  productNameMax: 120,
  productDescriptionMin: 10,
  productDescriptionMax: 1200,
  productMaterialMin: 2,
  productMaterialMax: 100,
  categoryMin: 1,
  categoryMax: 60,
  productPriceMin: 0,
  productPriceMax: 100_000_000,
  productStockMax: 100_000,
  productImageUrlMax: 300,
  productVariantsMax: 10,
  variantMax: 60,
  customerNameMin: 2,
  customerNameMax: 100,
  addressMin: 10,
  addressMax: 400,
  cityMin: 2,
  cityMax: 80,
  notesMax: 300,
  trackingNumberMax: 64,
  storeNameMin: 2,
  storeNameMax: 80,
  storeSlugMin: 2,
  storeSlugMax: 80,
  storeSlugPattern: /^[a-z0-9-]+$/,
  storeLocationMin: 2,
  storeLocationMax: 100,
  taglineMin: 5,
  taglineMax: 160,
  bankAccountInfoMax: 200,
} as const;

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  description: string;
  material: string;
  price: number;
  stock: number;
  imageUrl: string;
  variants: string[];
  featured: boolean;
  active: boolean;
  storeId?: string;
  storeName?: string;
  ownerId?: string;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface CartItem {
  productId: string;
  productName: string;
  category: ProductCategory;
  variant: string;
  unitPrice: number;
  imageUrl: string;
  quantity: number;
  maxStock: number;
  storeId?: string;
  storeName?: string;
  sellerId?: string;
}

export interface CheckoutFormInput {
  customerName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  paymentMethod: PaymentMethod;
  notes: string;
}

export type CheckoutValidationErrors = Partial<Record<keyof CheckoutFormInput, string>>;

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function calculateCartSummary(
  items: Pick<CartItem, 'unitPrice' | 'quantity'>[],
  freeShippingThreshold = 500_000,
  defaultShippingFee = 25_000
) {
  const itemCount = items.reduce((sum, item) => sum + Math.max(0, Math.floor(item.quantity)), 0);
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.unitPrice)) * Math.max(0, Math.floor(item.quantity)),
    0
  );
  const qualifiesFreeShipping = subtotal >= freeShippingThreshold && subtotal > 0;
  const shippingFee = subtotal === 0 ? 0 : qualifiesFreeShipping ? 0 : defaultShippingFee;
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - subtotal);
  const total = subtotal + shippingFee;

  return {
    itemCount,
    subtotal,
    shippingFee,
    total,
    qualifiesFreeShipping,
    remainingForFreeShipping,
    progressPercent: freeShippingThreshold > 0
      ? Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100))
      : 100,
  };
}

export function generateOrderNumber(seed?: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  if (seed) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    let suffix = '';
    let value = hash >>> 0;
    for (let i = 0; i < 6; i += 1) {
      suffix += alphabet[value % alphabet.length];
      value = Math.floor(value / alphabet.length) || ((hash >>> i) + i * 7);
    }
    return `KRS-${suffix}`;
  }
  const bytes = new Uint8Array(6);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `KRS-${suffix}`;
}

export function validateCheckoutForm(input: CheckoutFormInput): CheckoutValidationErrors {
  const errors: CheckoutValidationErrors = {};
  const name = input.customerName.trim();
  const phone = input.phone.trim();
  const address = input.address.trim();
  const city = input.city.trim();
  const postalCode = input.postalCode.trim();
  const notes = input.notes.trim();

  if (name.length < FIELD_LIMITS.customerNameMin || name.length > FIELD_LIMITS.customerNameMax) {
    errors.customerName = 'Nama lengkap wajib diisi (2–100 karakter).';
  }
  if (!FIELD_LIMITS.phonePattern.test(phone)) {
    errors.phone = 'Masukkan nomor HP atau WhatsApp yang valid (8–20 digit).';
  }
  if (address.length < FIELD_LIMITS.addressMin || address.length > FIELD_LIMITS.addressMax) {
    errors.address = 'Alamat lengkap minimal 10 karakter (jalan, nomor rumah, RT/RW).';
  }
  if (city.length < FIELD_LIMITS.cityMin || city.length > FIELD_LIMITS.cityMax) {
    errors.city = 'Nama kota atau kabupaten wajib diisi.';
  }
  if (!FIELD_LIMITS.postalCodePattern.test(postalCode)) {
    errors.postalCode = 'Kode pos harus terdiri dari 5 digit angka.';
  }
  if (!PAYMENT_METHODS.includes(input.paymentMethod)) {
    errors.paymentMethod = 'Pilih metode pembayaran yang tersedia.';
  }
  if (notes.length > FIELD_LIMITS.notesMax) {
    errors.notes = 'Catatan maksimal 300 karakter.';
  }

  return errors;
}

export function validateProductDraft(input: {
  name: string;
  category: string;
  description: string;
  material: string;
  price: number;
  stock: number;
  imageUrl: string;
  variants: string[];
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  const description = input.description.trim();
  const material = input.material.trim();
  const imageUrl = input.imageUrl.trim();
  const cleanedVariants = input.variants.map((v) => v.trim()).filter(Boolean);

  if (name.length < FIELD_LIMITS.productNameMin || name.length > FIELD_LIMITS.productNameMax) {
    errors.name = 'Nama produk wajib 2–120 karakter.';
  }
  if (
    input.category.trim().length < FIELD_LIMITS.categoryMin ||
    input.category.trim().length > FIELD_LIMITS.categoryMax
  ) {
    errors.category = 'Kategori produk wajib diisi (1–60 karakter).';
  }
  if (
    description.length < FIELD_LIMITS.productDescriptionMin ||
    description.length > FIELD_LIMITS.productDescriptionMax
  ) {
    errors.description = 'Deskripsi produk wajib 10–1200 karakter.';
  }
  if (
    material.length < FIELD_LIMITS.productMaterialMin ||
    material.length > FIELD_LIMITS.productMaterialMax
  ) {
    errors.material = 'Material wajib 2–100 karakter.';
  }
  if (
    !Number.isInteger(input.price) ||
    input.price < FIELD_LIMITS.productPriceMin ||
    input.price > FIELD_LIMITS.productPriceMax
  ) {
    errors.price = 'Harga harus berupa bilangan bulat antara Rp 0 – Rp 100.000.000.';
  }
  if (!Number.isInteger(input.stock) || input.stock < 0 || input.stock > FIELD_LIMITS.productStockMax) {
    errors.stock = 'Stok harus berupa angka bulat antara 0 – 100.000.';
  }
  if (imageUrl.length > FIELD_LIMITS.productImageUrlMax) {
    errors.imageUrl = 'URL gambar terlalu panjang (maksimal 300 karakter).';
  }
  if (
    cleanedVariants.length === 0 ||
    cleanedVariants.length > FIELD_LIMITS.productVariantsMax ||
    cleanedVariants.some((v) => v.length > FIELD_LIMITS.variantMax)
  ) {
    errors.variants = 'Isi 1–10 varian (maksimal 60 karakter per varian).';
  }

  return errors;
}

export function filterAndSortProducts(
  products: Product[],
  options: {
    category: string;
    searchQuery: string;
    sortBy: 'featured' | 'price-asc' | 'price-desc' | 'name';
    includeInactive?: boolean;
  }
): Product[] {
  const query = options.searchQuery.trim().toLowerCase();
  const filtered = products.filter((item) => {
    if (!options.includeInactive && !item.active) return false;
    if (options.category !== 'Semua' && item.category !== options.category) return false;
    if (query) {
      const hay = `${item.name} ${item.category} ${item.material} ${item.description}`.toLowerCase();
      return hay.includes(query);
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'price-asc') return a.price - b.price;
    if (options.sortBy === 'price-desc') return b.price - a.price;
    if (options.sortBy === 'name') return a.name.localeCompare(b.name, 'id');
    // featured first, then stock > 0, then name
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if ((a.stock > 0) !== (b.stock > 0)) return a.stock > 0 ? -1 : 1;
    return a.name.localeCompare(b.name, 'id');
  });
}

export function slugifyProductId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'produk';
}

export function canBuyerCancelOrder(status: OrderStatus): boolean {
  return status === 'Menunggu Konfirmasi';
}

export function upsertCartItem(cart: CartItem[], incoming: CartItem): CartItem[] {
  const existingIndex = cart.findIndex(
    (item) => item.productId === incoming.productId && item.variant === incoming.variant
  );
  if (existingIndex === -1) {
    const qty = Math.max(1, Math.min(incoming.quantity, Math.max(1, incoming.maxStock)));
    return [...cart, { ...incoming, quantity: qty }];
  }
  return cart.map((item, idx) => {
    if (idx !== existingIndex) return item;
    const nextQty = Math.min(item.quantity + incoming.quantity, Math.max(1, incoming.maxStock));
    return { ...item, quantity: nextQty, maxStock: incoming.maxStock };
  });
}

export function updateCartQuantity(
  cart: CartItem[],
  productId: string,
  variant: string,
  delta: number
): CartItem[] {
  return cart
    .map((item) => {
      if (item.productId !== productId || item.variant !== variant) return item;
      const nextQty = Math.min(item.quantity + delta, Math.max(1, item.maxStock));
      return { ...item, quantity: nextQty };
    })
    .filter((item) => item.quantity > 0);
}
