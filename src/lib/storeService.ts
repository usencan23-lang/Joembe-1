import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_SHOP_CONFIG, SEED_PRODUCTS, ShopConfigData } from '../data/seedCatalog';
import {
  CheckoutFormInput,
  generateOrderNumber,
  OrderStatus,
  Product,
  ProductCategory,
  slugifyProductId,
} from '../utils/validation';
import { ImportableProduct, resolveProductMatches } from '../utils/jsonImport';
import {
  buildStoreScopedProductId,
  CartStoreGroup,
  DEFAULT_SELLER_ID,
  DEFAULT_STORE_ID,
  slugifyStoreName,
  StoreDraftInput,
  StoreRecord,
} from '../utils/stores';

export interface StoreMetaInput {
  storeId: string;
  storeName: string;
  ownerId: string;
  isDefaultStore?: boolean;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerEmail: string;
  storeId: string;
  storeName: string;
  sellerId: string;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  paymentMethod: 'COD' | 'Transfer Bank';
  notes: string;
  subtotal: number;
  shippingFee: number;
  total: number;
  itemCount: number;
  status: OrderStatus;
  trackingNumber: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  variant: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface SavedCustomerProfile {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

export interface CreatedOrderSummary {
  orderId: string;
  orderNumber: string;
  storeId: string;
  storeName: string;
  subtotal: number;
  shippingFee: number;
  total: number;
  bankAccountInfo: string;
  whatsappNumber: string;
}

function toMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapProductDoc(id: string, data: Record<string, unknown>): Product {
  return {
    id,
    name: String(data.name ?? ''),
    category: data.category as ProductCategory,
    description: String(data.description ?? ''),
    material: String(data.material ?? ''),
    price: Number(data.price ?? 0),
    stock: Number(data.stock ?? 0),
    imageUrl: String(data.imageUrl ?? ''),
    variants: Array.isArray(data.variants) ? data.variants.map(String) : ['Standar'],
    featured: Boolean(data.featured),
    active: Boolean(data.active),
    storeId: typeof data.storeId === 'string' && data.storeId.trim() ? data.storeId.trim() : undefined,
    storeName: typeof data.storeName === 'string' && data.storeName.trim() ? data.storeName.trim() : undefined,
    ownerId: typeof data.ownerId === 'string' && data.ownerId.trim() ? data.ownerId.trim() : undefined,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapStoreDoc(id: string, data: Record<string, unknown>): StoreRecord {
  return {
    id,
    ownerId: String(data.ownerId ?? id),
    storeName: String(data.storeName ?? ''),
    slug: String(data.slug ?? id),
    tagline: String(data.tagline ?? ''),
    location: String(data.location ?? 'Muara Bengkal'),
    whatsappNumber: String(data.whatsappNumber ?? ''),
    bankAccountInfo: String(data.bankAccountInfo ?? ''),
    freeShippingThreshold: Number(data.freeShippingThreshold ?? 0),
    defaultShippingFee: Number(data.defaultShippingFee ?? 0),
    active: Boolean(data.active),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

// ---- Stores (/stores) ----
export async function fetchPublicStores(): Promise<StoreRecord[]> {
  const path = 'stores';
  try {
    const q = query(collection(db, path), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapStoreDoc(d.id, d.data()))
      .sort((a, b) => a.storeName.localeCompare(b.storeName, 'id'));
  } catch (error) {
    console.warn('Public stores fetch skipped:', error);
    return [];
  }
}

export async function fetchAllStoresForAdmin(): Promise<StoreRecord[]> {
  const path = 'stores';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapStoreDoc(d.id, d.data()))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStoreByOwner(ownerId: string): Promise<StoreRecord | null> {
  const path = `stores/${ownerId}`;
  try {
    const snap = await getDoc(doc(db, 'stores', ownerId));
    if (!snap.exists()) return null;
    return mapStoreDoc(snap.id, snap.data());
  } catch (error) {
    console.warn('Fetch own store failed:', error);
    return null;
  }
}

export async function saveStoreProfile(
  ownerId: string,
  draft: StoreDraftInput,
  isNew: boolean
): Promise<StoreRecord> {
  const path = `stores/${ownerId}`;
  const cleanName = draft.storeName.trim().slice(0, 80);
  const slug = slugifyStoreName(cleanName);
  const payloadBase = {
    storeName: cleanName,
    slug,
    tagline: draft.tagline.trim().slice(0, 160),
    location: draft.location.trim().slice(0, 100),
    whatsappNumber: draft.whatsappNumber.trim().slice(0, 20),
    bankAccountInfo: draft.bankAccountInfo.trim().slice(0, 200),
    freeShippingThreshold: Math.min(100_000_000, Math.max(0, Math.round(draft.freeShippingThreshold))),
    defaultShippingFee: Math.min(1_000_000, Math.max(0, Math.round(draft.defaultShippingFee))),
    active: isNew ? true : Boolean(draft.active ?? true),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'stores', ownerId);
    if (isNew) {
      await setDoc(ref, {
        ownerId,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payloadBase);
    }
    return {
      id: ownerId,
      ownerId,
      storeName: payloadBase.storeName,
      slug: payloadBase.slug,
      tagline: payloadBase.tagline,
      location: payloadBase.location,
      whatsappNumber: payloadBase.whatsappNumber,
      bankAccountInfo: payloadBase.bankAccountInfo,
      freeShippingThreshold: payloadBase.freeShippingThreshold,
      defaultShippingFee: payloadBase.defaultShippingFee,
      active: payloadBase.active,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function toggleStoreActiveByAdmin(
  store: StoreRecord,
  active: boolean
): Promise<void> {
  const path = `stores/${store.id}`;
  try {
    await updateDoc(doc(db, 'stores', store.id), {
      storeName: store.storeName,
      slug: store.slug,
      tagline: store.tagline,
      location: store.location,
      whatsappNumber: store.whatsappNumber,
      bankAccountInfo: store.bankAccountInfo,
      freeShippingThreshold: store.freeShippingThreshold,
      defaultShippingFee: store.defaultShippingFee,
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---- Products & Product Images ----
export async function fetchPublicProducts(): Promise<Product[] | null> {
  const path = 'products';
  try {
    const q = query(collection(db, path), where('active', '==', true), limit(500));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs.map((d) => mapProductDoc(d.id, d.data()));
  } catch (error) {
    console.warn('Catalog fallback to bundled seed data:', error);
    return null;
  }
}

export async function fetchPublicProductImages(): Promise<Record<string, string>> {
  const path = 'productImages';
  try {
    const q = query(collection(db, path), where('active', '==', true), limit(500));
    const snap = await getDocs(q);
    const map: Record<string, string> = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        map[d.id] = data.dataUrl;
      }
    });
    return map;
  } catch (error) {
    console.warn('Product images fetch skipped:', error);
    return {};
  }
}

export async function fetchAllProductImagesForAdmin(): Promise<Record<string, string>> {
  const path = 'productImages';
  try {
    const q = query(collection(db, path), limit(500));
    const snap = await getDocs(q);
    const map: Record<string, string> = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        map[d.id] = data.dataUrl;
      }
    });
    return map;
  } catch (error) {
    console.warn('Admin product images fetch skipped:', error);
    return {};
  }
}

export async function fetchProductImagesForSeller(ownerId: string): Promise<Record<string, string>> {
  const path = 'productImages';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(500));
    const snap = await getDocs(q);
    const map: Record<string, string> = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        map[d.id] = data.dataUrl;
      }
    });
    return map;
  } catch (error) {
    console.warn('Seller product images fetch skipped:', error);
    return {};
  }
}

export async function fetchAllProductsForAdmin(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapProductDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchProductsForSeller(ownerId: string): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapProductDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---- Platform Config (/shopConfig/public) ----
export async function fetchShopConfig(): Promise<ShopConfigData> {
  try {
    const snap = await getDoc(doc(db, 'shopConfig', 'public'));
    if (!snap.exists()) return DEFAULT_SHOP_CONFIG;
    const data = snap.data();
    return {
      storeName: String(data.storeName ?? DEFAULT_SHOP_CONFIG.storeName),
      tagline: String(data.tagline ?? DEFAULT_SHOP_CONFIG.tagline),
      whatsappNumber: String(data.whatsappNumber ?? DEFAULT_SHOP_CONFIG.whatsappNumber),
      bankAccountInfo: String(data.bankAccountInfo ?? DEFAULT_SHOP_CONFIG.bankAccountInfo),
      freeShippingThreshold: Number(data.freeShippingThreshold ?? DEFAULT_SHOP_CONFIG.freeShippingThreshold),
      defaultShippingFee: Number(data.defaultShippingFee ?? DEFAULT_SHOP_CONFIG.defaultShippingFee),
    };
  } catch {
    return DEFAULT_SHOP_CONFIG;
  }
}

export async function saveShopConfig(config: ShopConfigData): Promise<void> {
  const path = 'shopConfig/public';
  try {
    await setDoc(doc(db, 'shopConfig', 'public'), {
      storeName: config.storeName.trim().slice(0, 80),
      tagline: config.tagline.trim().slice(0, 160),
      whatsappNumber: config.whatsappNumber.trim().slice(0, 20),
      bankAccountInfo: config.bankAccountInfo.trim().slice(0, 200),
      freeShippingThreshold: Math.max(0, Math.round(config.freeShippingThreshold)),
      defaultShippingFee: Math.max(0, Math.round(config.defaultShippingFee)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function buildSafeProductFields(item: {
  name: string;
  category: string;
  description: string;
  material: string;
  price: number;
  stock: number;
  imageUrl: string;
  variants: string[];
  featured: boolean;
  active: boolean;
}) {
  const cleanVariants = item.variants
    .map((v) => v.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 10);
  return {
    name: item.name.trim().slice(0, 120),
    category: item.category.trim().slice(0, 60),
    description: item.description.trim().slice(0, 1200),
    material: item.material.trim().slice(0, 100),
    price: Math.min(100_000_000, Math.max(0, Math.round(item.price))),
    stock: Math.min(100_000, Math.max(0, Math.round(item.stock))),
    imageUrl: item.imageUrl.trim().slice(0, 300),
    variants: cleanVariants.length > 0 ? cleanVariants : ['Standar'],
    featured: Boolean(item.featured),
    active: Boolean(item.active),
  };
}

export async function seedInitialCatalogToFirestore(
  existingProductIds?: Set<string>
): Promise<number> {
  const path = 'products';
  try {
    let knownIds = existingProductIds;
    if (!knownIds) {
      const snap = await getDocs(query(collection(db, 'products'), limit(500)));
      knownIds = new Set(snap.docs.map((d) => d.id));
    }

    const batch = writeBatch(db);
    let count = 0;
    for (const item of SEED_PRODUCTS) {
      const ref = doc(db, 'products', item.id);
      const fields = buildSafeProductFields(item);
      if (knownIds.has(item.id)) {
        batch.update(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ...fields,
          storeId: DEFAULT_STORE_ID,
          storeName: DEFAULT_SHOP_CONFIG.storeName,
          ownerId: DEFAULT_SELLER_ID,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      count += 1;
    }
    const configRef = doc(db, 'shopConfig', 'public');
    batch.set(configRef, {
      ...DEFAULT_SHOP_CONFIG,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProductToFirestore(
  draft: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
  hasStoredImage?: boolean,
  storeMeta?: StoreMetaInput
): Promise<string> {
  const suffix = Math.random().toString(36).slice(2, 6);
  const id =
    existingId ||
    (storeMeta
      ? `${buildStoreScopedProductId(storeMeta.storeId, draft.name, storeMeta.isDefaultStore)}-${suffix}`
      : `${slugifyProductId(draft.name)}-${suffix}`);
  const path = `products/${id}`;
  try {
    const ref = doc(db, 'products', id);
    const fields = buildSafeProductFields(draft);
    if (existingId) {
      const batch = writeBatch(db);
      const updatePayload: Record<string, unknown> = {
        ...fields,
        updatedAt: serverTimestamp(),
      };
      if (storeMeta?.storeName) {
        updatePayload.storeName = storeMeta.storeName.trim().slice(0, 80);
      }
      batch.update(ref, updatePayload);
      if (hasStoredImage) {
        batch.update(doc(db, 'productImages', id), {
          active: Boolean(draft.active),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      const createPayload: Record<string, unknown> = {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (storeMeta) {
        createPayload.storeId = storeMeta.storeId;
        createPayload.storeName = storeMeta.storeName.trim().slice(0, 80);
        createPayload.ownerId = storeMeta.ownerId;
      }
      await setDoc(ref, createPayload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'products', productId));
    batch.delete(doc(db, 'productImages', productId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface ImportProgress {
  saved: number;
  total: number;
  phase: 'products' | 'images';
}

export async function importProductsToFirestore(
  items: ImportableProduct[],
  onProgress?: (progress: ImportProgress) => void,
  existingProducts?: Product[],
  storeMeta?: StoreMetaInput
): Promise<{
  productsCount: number;
  createdCount: number;
  updatedCount: number;
  imagesCount: number;
}> {
  let currentPath = 'products';
  const PRODUCT_CHUNK_SIZE = 150;
  const IMAGE_CHUNK_SIZE = 12;
  try {
    let catalog = existingProducts;
    if (!catalog) {
      if (storeMeta && !storeMeta.isDefaultStore && storeMeta.storeId !== DEFAULT_STORE_ID) {
        catalog = await fetchProductsForSeller(storeMeta.ownerId);
      } else {
        const snap = await getDocs(query(collection(db, 'products'), limit(500)));
        catalog = snap.docs.map((d) => mapProductDoc(d.id, d.data()));
      }
    }

    const { matches, createCount, updateCount } = resolveProductMatches(
      items,
      catalog,
      storeMeta
        ? { storeId: storeMeta.storeId, isDefaultStore: storeMeta.isDefaultStore }
        : undefined
    );

    let imported = 0;
    const total = matches.length;
    onProgress?.({ saved: 0, total, phase: 'products' });
    for (let i = 0; i < total; i += PRODUCT_CHUNK_SIZE) {
      const chunk = matches.slice(i, i + PRODUCT_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const match of chunk) {
        const ref = doc(db, 'products', match.targetId);
        if (match.action === 'update' && match.existing) {
          const prev = match.existing;
          const fields = buildSafeProductFields({
            name: match.item.name || prev.name,
            category: match.item.category || prev.category,
            description: match.item.description || prev.description,
            material: match.item.material || prev.material,
            price: match.item.price,
            stock: match.item.stock,
            imageUrl: match.item.imageUrl || prev.imageUrl,
            variants: match.item.variants.length > 0 ? match.item.variants : prev.variants,
            featured: prev.featured || match.item.featured,
            active: match.item.active,
          });
          const updatePayload: Record<string, unknown> = {
            ...fields,
            updatedAt: serverTimestamp(),
          };
          if (storeMeta?.storeName) {
            updatePayload.storeName = storeMeta.storeName.trim().slice(0, 80);
          }
          batch.update(ref, updatePayload);
        } else {
          const fields = buildSafeProductFields(match.item);
          const createPayload: Record<string, unknown> = {
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (storeMeta) {
            createPayload.storeId = storeMeta.storeId;
            createPayload.storeName = storeMeta.storeName.trim().slice(0, 80);
            createPayload.ownerId = storeMeta.ownerId;
          }
          batch.set(ref, createPayload);
        }
        imported += 1;
      }
      await batch.commit();
      onProgress?.({ saved: imported, total, phase: 'products' });
    }

    currentPath = 'productImages';
    const matchesWithPhoto = matches.filter(
      (m) => m.item.photo && m.item.photo.dataUrl.length >= 32 && m.item.photo.dataUrl.length <= 150000
    );
    let savedImages = 0;
    if (matchesWithPhoto.length > 0) {
      onProgress?.({ saved: 0, total: matchesWithPhoto.length, phase: 'images' });
      for (let i = 0; i < matchesWithPhoto.length; i += IMAGE_CHUNK_SIZE) {
        const chunk = matchesWithPhoto.slice(i, i + IMAGE_CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const match of chunk) {
          const photo = match.item.photo!;
          const imgRef = doc(db, 'productImages', match.targetId);
          const imgPayload: Record<string, unknown> = {
            productId: match.targetId,
            dataUrl: photo.dataUrl,
            mimeType: photo.mimeType,
            width: Math.max(1, Math.min(1200, Math.round(photo.width))),
            height: Math.max(1, Math.min(1200, Math.round(photo.height))),
            active: Boolean(match.item.active),
            updatedAt: serverTimestamp(),
          };
          if (storeMeta) {
            imgPayload.storeId = storeMeta.storeId;
            imgPayload.ownerId = storeMeta.ownerId;
          }
          batch.set(imgRef, imgPayload);
          savedImages += 1;
        }
        await batch.commit();
        onProgress?.({ saved: savedImages, total: matchesWithPhoto.length, phase: 'images' });
      }
    }

    return {
      productsCount: imported,
      createdCount: createCount,
      updatedCount: updateCount,
      imagesCount: savedImages,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, currentPath);
  }
}

// ---- Multi-Store Orders (/orders) ----
export async function createOrdersPerStoreInFirestore(params: {
  buyerId: string;
  buyerEmail: string;
  form: CheckoutFormInput;
  storeGroups: CartStoreGroup[];
}): Promise<CreatedOrderSummary[]> {
  const path = 'orders';
  try {
    const batch = writeBatch(db);
    const created: CreatedOrderSummary[] = [];

    params.storeGroups.forEach((group, groupIdx) => {
      const orderId = `ord-${Date.now()}-${groupIdx}-${Math.random().toString(36).slice(2, 6)}`;
      const orderNumber = generateOrderNumber();
      const orderRef = doc(db, 'orders', orderId);
      const subtotal = Math.round(group.subtotal);
      const shippingFee = Math.round(group.shippingFee);
      const total = subtotal + shippingFee;

      batch.set(orderRef, {
        orderNumber,
        buyerId: params.buyerId,
        buyerEmail: params.buyerEmail,
        storeId: group.storeId,
        storeName: group.storeName.trim().slice(0, 80),
        sellerId: group.sellerId,
        customerName: params.form.customerName.trim().slice(0, 100),
        phone: params.form.phone.trim().slice(0, 20),
        address: params.form.address.trim().slice(0, 400),
        city: params.form.city.trim().slice(0, 80),
        postalCode: params.form.postalCode.trim().slice(0, 5),
        paymentMethod: params.form.paymentMethod,
        notes: params.form.notes.trim().slice(0, 300),
        subtotal,
        shippingFee,
        total,
        itemCount: Math.max(1, Math.round(group.itemCount)),
        status: 'Menunggu Konfirmasi',
        trackingNumber: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      group.items.forEach((item, index) => {
        const itemRef = doc(db, 'orders', orderId, 'items', `item-${index + 1}`);
        const unitPrice = Math.round(item.unitPrice);
        const quantity = Math.max(1, Math.min(99, Math.round(item.quantity)));
        batch.set(itemRef, {
          orderId,
          productId: item.productId,
          productName: item.productName.trim().slice(0, 120),
          variant: item.variant.trim().slice(0, 60),
          unitPrice,
          quantity,
          lineTotal: unitPrice * quantity,
          createdAt: serverTimestamp(),
        });
      });

      created.push({
        orderId,
        orderNumber,
        storeId: group.storeId,
        storeName: group.storeName,
        subtotal,
        shippingFee,
        total,
        bankAccountInfo: group.bankAccountInfo,
        whatsappNumber: group.whatsappNumber,
      });
    });

    // Save buyer profile privately for convenience on next checkout
    const profileRef = doc(db, 'users', params.buyerId, 'private', 'profile');
    batch.set(profileRef, {
      fullName: params.form.customerName.trim().slice(0, 100),
      phone: params.form.phone.trim().slice(0, 20),
      address: params.form.address.trim().slice(0, 400),
      city: params.form.city.trim().slice(0, 80),
      postalCode: params.form.postalCode.trim().slice(0, 5),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function mapOrderDoc(id: string, data: Record<string, unknown>): OrderRecord {
  const storeId = typeof data.storeId === 'string' && data.storeId.trim() ? data.storeId.trim() : DEFAULT_STORE_ID;
  return {
    id,
    orderNumber: String(data.orderNumber ?? ''),
    buyerId: String(data.buyerId ?? ''),
    buyerEmail: String(data.buyerEmail ?? ''),
    storeId,
    storeName: typeof data.storeName === 'string' && data.storeName.trim() ? data.storeName.trim() : DEFAULT_SHOP_CONFIG.storeName,
    sellerId: typeof data.sellerId === 'string' && data.sellerId.trim() ? data.sellerId.trim() : DEFAULT_SELLER_ID,
    customerName: String(data.customerName ?? ''),
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    city: String(data.city ?? ''),
    postalCode: String(data.postalCode ?? ''),
    paymentMethod: data.paymentMethod === 'Transfer Bank' ? 'Transfer Bank' : 'COD',
    notes: String(data.notes ?? ''),
    subtotal: Number(data.subtotal ?? 0),
    shippingFee: Number(data.shippingFee ?? 0),
    total: Number(data.total ?? 0),
    itemCount: Number(data.itemCount ?? 0),
    status: (data.status as OrderStatus) ?? 'Menunggu Konfirmasi',
    trackingNumber: String(data.trackingNumber ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function fetchBuyerOrders(buyerId: string): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(
      collection(db, path),
      where('buyerId', '==', buyerId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapOrderDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSellerOrders(sellerId: string): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(
      collection(db, path),
      where('sellerId', '==', sellerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapOrderDoc(d.id, d.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllOrdersForAdmin(): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapOrderDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  const path = `orders/${orderId}/items`;
  try {
    const q = query(collection(db, 'orders', orderId, 'items'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        orderId: String(data.orderId ?? orderId),
        productId: String(data.productId ?? ''),
        productName: String(data.productName ?? ''),
        variant: String(data.variant ?? ''),
        unitPrice: Number(data.unitPrice ?? 0),
        quantity: Number(data.quantity ?? 1),
        lineTotal: Number(data.lineTotal ?? 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderStatusBySeller(
  orderId: string,
  status: OrderStatus,
  trackingNumber: string
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      trackingNumber: trackingNumber.trim().slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelOrderByBuyer(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'Dibatalkan',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchSavedCustomerProfile(userId: string): Promise<SavedCustomerProfile | null> {
  const path = `users/${userId}/private/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'private', 'profile'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      fullName: String(data.fullName ?? ''),
      phone: String(data.phone ?? ''),
      address: String(data.address ?? ''),
      city: String(data.city ?? ''),
      postalCode: String(data.postalCode ?? ''),
    };
  } catch {
    return null;
  }
}
