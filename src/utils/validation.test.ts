import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCartSummary,
  canBuyerCancelOrder,
  FIELD_LIMITS,
  filterAndSortProducts,
  generateOrderNumber,
  Product,
  slugifyProductId,
  updateCartQuantity,
  upsertCartItem,
  validateCheckoutForm,
  validateProductDraft,
} from './validation';

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'dripper-keramik',
    name: 'Dripper & Server Keramik Bintik',
    category: 'Kopi & Teh',
    description: 'Set alat seduh manual berbahan stoneware matte dengan hasil ekstraksi seimbang.',
    material: 'Stoneware Yogyakarta',
    price: 385000,
    stock: 12,
    imageUrl: '/src/assets/images/sample.jpg',
    variants: ['Putih Bintik', 'Arang Matte'],
    featured: true,
    active: true,
  },
  {
    id: 'tote-kulit',
    name: 'Tas Tote Kulit Nabati Espresso',
    category: 'Tas & Kulit',
    description: 'Tas harian kulit full-grain samak nabati dengan paku keling kuningan.',
    material: 'Kulit Sapi Garut',
    price: 790000,
    stock: 4,
    imageUrl: '/src/assets/images/sample2.jpg',
    variants: ['Espresso'],
    featured: true,
    active: true,
  },
  {
    id: 'lilin-cedar',
    name: 'Lilin Kedelai Kayu Cendana',
    category: 'Aroma',
    description: 'Lilin aromaterapi berbahan kedelai alami dalam gelas amber dengan tutup walnut.',
    material: 'Lilin Kedelai Bali',
    price: 185000,
    stock: 0,
    imageUrl: '/src/assets/images/sample3.jpg',
    variants: ['220 gr'],
    featured: false,
    active: true,
  },
  {
    id: 'hidden-item',
    name: 'Produk Arsip',
    category: 'Keramik',
    description: 'Produk tidak aktif untuk pengujian filter etalase publik.',
    material: 'Keramik',
    price: 120000,
    stock: 3,
    imageUrl: '',
    variants: ['Standar'],
    featured: false,
    active: false,
  },
];

test('calculateCartSummary applies free shipping threshold accurately', () => {
  const belowThreshold = calculateCartSummary([{ unitPrice: 200000, quantity: 2 }], 500000, 25000);
  assert.equal(belowThreshold.itemCount, 2);
  assert.equal(belowThreshold.subtotal, 400000);
  assert.equal(belowThreshold.shippingFee, 25000);
  assert.equal(belowThreshold.total, 425000);
  assert.equal(belowThreshold.qualifiesFreeShipping, false);
  assert.equal(belowThreshold.remainingForFreeShipping, 100000);

  const aboveThreshold = calculateCartSummary([{ unitPrice: 250000, quantity: 2 }], 500000, 25000);
  assert.equal(aboveThreshold.shippingFee, 0);
  assert.equal(aboveThreshold.total, 500000);
  assert.equal(aboveThreshold.qualifiesFreeShipping, true);
  assert.equal(aboveThreshold.progressPercent, 100);

  const empty = calculateCartSummary([], 500000, 25000);
  assert.equal(empty.total, 0);
  assert.equal(empty.shippingFee, 0);
});

test('validateCheckoutForm catches missing and malformed fields', () => {
  const invalid = validateCheckoutForm({
    customerName: 'A',
    phone: 'abc',
    address: 'Pendek',
    city: '',
    postalCode: '123',
    paymentMethod: 'COD',
    notes: '',
  });
  assert.ok(invalid.customerName);
  assert.ok(invalid.phone);
  assert.ok(invalid.address);
  assert.ok(invalid.city);
  assert.ok(invalid.postalCode);

  const valid = validateCheckoutForm({
    customerName: 'Budi Santoso',
    phone: '081234567890',
    address: 'Jl. Dago Pakar Barat No. 18, RT 02 RW 04',
    city: 'Bandung',
    postalCode: '40198',
    paymentMethod: 'Transfer Bank',
    notes: 'Titip di pos satpam jika rumah kosong.',
  });
  assert.equal(Object.keys(valid).length, 0);
});

test('validateProductDraft enforces blueprint boundaries', () => {
  const valid = validateProductDraft({
    name: 'Cangkir Keramik Pasir',
    category: 'Keramik',
    description: 'Cangkir keramik buatan tangan dengan glasir matte lembut.',
    material: 'Stoneware Kasongan',
    price: 165000,
    stock: 10,
    imageUrl: '',
    variants: ['Pasir', 'Arang'],
  });
  assert.equal(Object.keys(valid).length, 0);

  const invalid = validateProductDraft({
    name: 'X',
    category: '',
    description: 'Terlalu',
    material: '',
    price: -100,
    stock: -1,
    imageUrl: '',
    variants: [],
  });
  assert.ok(invalid.name);
  assert.ok(invalid.category);
  assert.ok(invalid.description);
  assert.ok(invalid.material);
  assert.ok(invalid.price);
  assert.ok(invalid.stock);
  assert.ok(invalid.variants);
});

test('filterAndSortProducts hides inactive items by default and filters by category/search', () => {
  const allActive = filterAndSortProducts(SAMPLE_PRODUCTS, {
    category: 'Semua',
    searchQuery: '',
    sortBy: 'featured',
  });
  assert.equal(allActive.length, 3);

  const byCategory = filterAndSortProducts(SAMPLE_PRODUCTS, {
    category: 'Tas & Kulit',
    searchQuery: '',
    sortBy: 'featured',
  });
  assert.equal(byCategory.length, 1);
  assert.equal(byCategory[0].id, 'tote-kulit');

  const bySearch = filterAndSortProducts(SAMPLE_PRODUCTS, {
    category: 'Semua',
    searchQuery: 'cendana',
    sortBy: 'price-asc',
  });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].id, 'lilin-cedar');

  const sortedDesc = filterAndSortProducts(SAMPLE_PRODUCTS, {
    category: 'Semua',
    searchQuery: '',
    sortBy: 'price-desc',
  });
  assert.equal(sortedDesc[0].id, 'tote-kulit');
  assert.equal(sortedDesc[2].id, 'lilin-cedar');
});

test('upsertCartItem and updateCartQuantity respect stock caps and remove at zero', () => {
  const initial = upsertCartItem([], {
    productId: 'p1',
    productName: 'Produk Satu',
    category: 'Keramik',
    variant: 'Putih',
    unitPrice: 100000,
    imageUrl: '',
    quantity: 2,
    maxStock: 3,
  });
  assert.equal(initial[0].quantity, 2);

  const capped = upsertCartItem(initial, { ...initial[0], quantity: 5 });
  assert.equal(capped[0].quantity, 3);

  const decremented = updateCartQuantity(capped, 'p1', 'Putih', -1);
  assert.equal(decremented[0].quantity, 2);

  const removed = updateCartQuantity(decremented, 'p1', 'Putih', -2);
  assert.equal(removed.length, 0);
});

test('generateOrderNumber matches blueprint pattern and canBuyerCancelOrder locks terminal states', () => {
  const num = generateOrderNumber('deterministic-seed-42');
  assert.match(num, FIELD_LIMITS.orderNumberPattern);
  assert.equal(canBuyerCancelOrder('Menunggu Konfirmasi'), true);
  assert.equal(canBuyerCancelOrder('Diproses'), false);
  assert.equal(canBuyerCancelOrder('Dikirim'), false);
  assert.equal(canBuyerCancelOrder('Selesai'), false);
  assert.equal(canBuyerCancelOrder('Dibatalkan'), false);
  assert.equal(slugifyProductId('Nampan Kayu Jati Solid!'), 'nampan-kayu-jati-solid');
});
