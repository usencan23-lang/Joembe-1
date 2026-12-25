import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStoreScopedProductId,
  DEFAULT_SELLER_ID,
  DEFAULT_STORE_ID,
  getEffectiveProductSellerId,
  getEffectiveProductStoreId,
  groupCartItemsByStore,
  slugifyStoreName,
  StoreRecord,
  validateStoreDraft,
} from './stores';
import { resolveProductMatches } from './jsonImport';
import { CartItem, Product } from './validation';

const STORE_A: StoreRecord = {
  id: 'uidSellerA123',
  ownerId: 'uidSellerA123',
  storeName: 'Warung Etam Berkah',
  slug: 'warung-etam-berkah',
  tagline: 'Sembako dan kebutuhan harian warga Muara Bengkal.',
  location: 'Muara Bengkal Ulu',
  whatsappNumber: '081255550001',
  bankAccountInfo: 'BRI 0011-2233-44 a.n. Warung Etam',
  freeShippingThreshold: 100_000,
  defaultShippingFee: 10_000,
  active: true,
};

const STORE_B: StoreRecord = {
  id: 'uidSellerB456',
  ownerId: 'uidSellerB456',
  storeName: 'Kopi Bengkal Roastery',
  slug: 'kopi-bengkal-roastery',
  tagline: 'Kopi sangrai lokal pilihan Kutai Timur.',
  location: 'Muara Bengkal Ilir',
  whatsappNumber: '081255550002',
  bankAccountInfo: 'Mandiri 123-456-789 a.n. Kopi Bengkal',
  freeShippingThreshold: 200_000,
  defaultShippingFee: 15_000,
  active: true,
};

test('slugifyStoreName and buildStoreScopedProductId generate safe unique IDs', () => {
  assert.equal(slugifyStoreName('Warung Etam & Berkah!'), 'warung-etam-berkah');
  assert.equal(slugifyStoreName('A'), 'a-toko');
  assert.equal(buildStoreScopedProductId(DEFAULT_STORE_ID, 'Kopi Tubruk', true), 'kopi-tubruk');
  const idA = buildStoreScopedProductId('uidSellerA123', 'Kopi Tubruk');
  const idB = buildStoreScopedProductId('uidSellerB456', 'Kopi Tubruk');
  assert.notEqual(idA, idB);
  assert.match(idA, /^[a-z0-9-]+$/);
  assert.match(idB, /^[a-z0-9-]+$/);
});

test('validateStoreDraft validates boundaries matching firebase-blueprint.json', () => {
  const valid = validateStoreDraft({
    storeName: 'Toko Sinar Jaya',
    tagline: 'Kebutuhan rumah tangga dan pakan ternak lengkap.',
    location: 'Muara Bengkal',
    whatsappNumber: '081234567890',
    bankAccountInfo: 'BCA 1234567890 a.n. Sinar Jaya',
    freeShippingThreshold: 150_000,
    defaultShippingFee: 15_000,
  });
  assert.equal(Object.keys(valid).length, 0);

  const invalid = validateStoreDraft({
    storeName: 'X',
    tagline: 'Hi',
    location: 'A',
    whatsappNumber: 'abc',
    bankAccountInfo: 'x'.repeat(201),
    freeShippingThreshold: -100,
    defaultShippingFee: 2_000_000,
  });
  assert.ok(invalid.storeName);
  assert.ok(invalid.tagline);
  assert.ok(invalid.location);
  assert.ok(invalid.whatsappNumber);
  assert.ok(invalid.bankAccountInfo);
  assert.ok(invalid.freeShippingThreshold);
  assert.ok(invalid.defaultShippingFee);
});

test('legacy products default to JOEMBE main store ownership', () => {
  const legacy: Pick<Product, 'storeId' | 'ownerId'> = {};
  assert.equal(getEffectiveProductStoreId(legacy), DEFAULT_STORE_ID);
  assert.equal(getEffectiveProductSellerId(legacy), DEFAULT_SELLER_ID);

  const owned: Pick<Product, 'storeId' | 'ownerId'> = {
    storeId: STORE_A.id,
    ownerId: STORE_A.ownerId,
  };
  assert.equal(getEffectiveProductStoreId(owned), STORE_A.id);
  assert.equal(getEffectiveProductSellerId(owned), STORE_A.ownerId);
});

test('groupCartItemsByStore splits orders and calculates shipping per store', () => {
  const cart: CartItem[] = [
    {
      productId: 'p1',
      productName: 'Beras 5kg',
      category: 'Sembako',
      variant: 'Karung',
      unitPrice: 75_000,
      imageUrl: '',
      quantity: 2, // 150.000 >= free threshold 100.000 -> Gratis ongkir!
      maxStock: 10,
      storeId: STORE_A.id,
      storeName: STORE_A.storeName,
      sellerId: STORE_A.ownerId,
    },
    {
      productId: 'p2',
      productName: 'Kopi Robusta 250g',
      category: 'Kopi',
      variant: 'Bubuk',
      unitPrice: 60_000,
      imageUrl: '',
      quantity: 1, // 60.000 < free threshold 200.000 -> Ongkir 15.000
      maxStock: 5,
      storeId: STORE_B.id,
      storeName: STORE_B.storeName,
      sellerId: STORE_B.ownerId,
    },
    {
      productId: 'p3',
      productName: 'Dripper Legacy',
      category: 'Keramik',
      variant: 'Putih',
      unitPrice: 100_000,
      imageUrl: '',
      quantity: 1, // no storeId -> defaults to joembe-utama, ongkir 25.000
      maxStock: 3,
    },
  ];

  const grouped = groupCartItemsByStore(
    cart,
    { [STORE_A.id]: STORE_A, [STORE_B.id]: STORE_B },
    {
      storeName: 'JOEMBE',
      whatsappNumber: '081280004512',
      bankAccountInfo: 'BCA 8010',
      freeShippingThreshold: 500_000,
      defaultShippingFee: 25_000,
    }
  );

  assert.equal(grouped.groups.length, 3);
  const gA = grouped.groups.find((g) => g.storeId === STORE_A.id)!;
  const gB = grouped.groups.find((g) => g.storeId === STORE_B.id)!;
  const gDefault = grouped.groups.find((g) => g.storeId === DEFAULT_STORE_ID)!;

  assert.equal(gA.shippingFee, 0);
  assert.equal(gA.total, 150_000);
  assert.equal(gB.shippingFee, 15_000);
  assert.equal(gB.total, 75_000);
  assert.equal(gDefault.sellerId, DEFAULT_SELLER_ID);
  assert.equal(gDefault.shippingFee, 25_000);
  assert.equal(gDefault.total, 125_000);
  assert.equal(grouped.itemCount, 4);
  assert.equal(grouped.subtotal, 310_000);
  assert.equal(grouped.shippingFee, 40_000);
  assert.equal(grouped.total, 350_000);
});

test('resolveProductMatches isolates duplicate names and IDs per store', () => {
  const existing: Product[] = [
    {
      id: buildStoreScopedProductId(STORE_A.id, 'Beras 5kg'),
      name: 'Beras 5kg',
      category: 'Sembako',
      description: 'Beras pulen pilihan kualitas terbaik.',
      material: 'Karung',
      price: 75_000,
      stock: 10,
      imageUrl: '',
      variants: ['5kg'],
      featured: false,
      active: true,
      storeId: STORE_A.id,
      storeName: STORE_A.storeName,
      ownerId: STORE_A.ownerId,
    },
  ];

  // Store B importing the exact same KasirToko ID & product name MUST create a new namespaced product
  const resB = resolveProductMatches(
    [
      {
        id: 'beras-5kg',
        name: 'Beras 5kg',
        category: 'Sembako',
        description: 'Beras pulen toko B kualitas mantap.',
        material: 'Karung',
        price: 78_000,
        stock: 5,
        imageUrl: '',
        variants: ['5kg'],
        featured: false,
        active: true,
      },
    ],
    existing,
    { storeId: STORE_B.id }
  );
  assert.equal(resB.createCount, 1);
  assert.equal(resB.updateCount, 0);
  assert.notEqual(resB.matches[0].targetId, existing[0].id);

  // Store A re-importing the same name MUST update its own product in-place
  const resA = resolveProductMatches(
    [
      {
        id: 'beras-5kg',
        name: '  beras   5kg ',
        category: 'Sembako',
        description: 'Beras pulen pilihan terbaru.',
        material: 'Karung',
        price: 80_000,
        stock: 12,
        imageUrl: '',
        variants: ['5kg'],
        featured: false,
        active: true,
      },
    ],
    existing,
    { storeId: STORE_A.id }
  );
  assert.equal(resA.createCount, 0);
  assert.equal(resA.updateCount, 1);
  assert.equal(resA.matches[0].targetId, existing[0].id);
});
