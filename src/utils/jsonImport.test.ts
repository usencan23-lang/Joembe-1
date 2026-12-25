import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLocalDevicePath,
  normalizeBase64Image,
} from './imageCompress';
import {
  exportProductsToJson,
  generateSampleProductsJson,
  normalizeProductNameKey,
  parseProductsFromChunks,
  parseProductsJson,
  resolveProductMatches,
} from './jsonImport';

test('parseProductsJson accepts valid English array and sample JSON', () => {
  const sample = generateSampleProductsJson();
  const result = parseProductsJson(sample);
  assert.equal(result.formatError, undefined);
  assert.equal(result.errors.length, 0);
  assert.equal(result.validItems.length, 2);
  assert.equal(result.validItems[0].id, 'teko-keramik-minimalis');
});

test('parseProductsJson imports KasirToko backup format accurately', () => {
  const kasirTokoBackup = JSON.stringify({
    exportedAt: '2026-12-24T23:52:24.779178Z',
    app: 'KasirToko',
    products: [
      {
        id: 'prd-1797841629308',
        barcode: 'BRG-190640',
        name: 'makanan burung RACIKAN MADURA',
        costPrice: 14000,
        sellPrice: 20000,
        stock: 40,
        minStock: 5,
        unit: 'pcs',
        category: 'Umum',
        photoPath: '/data/user/0/com.kasirtoko/files/bird.jpg',
      },
      {
        id: 'prd-1797841629309',
        barcode: 'BRG-190641',
        name: 'TEMPAT MINUM AYAM 3,8 L',
        costPrice: 12000,
        sellPrice: 18000,
        stock: 15,
        minStock: 3,
        unit: 'unit',
        category: 'Perlengkapan Ternak',
        photoPath: 'file:///storage/emulated/0/photo.png',
      },
    ],
    transactions: [{ id: 'trx-1', total: 20000 }],
  });

  const result = parseProductsJson(kasirTokoBackup);
  assert.equal(result.formatError, undefined);
  assert.equal(result.detectedSource, 'KasirToko');
  assert.equal(result.errors.length, 0);
  assert.equal(result.validItems.length, 2);
  assert.equal(result.validItems[0].price, 20000);
  assert.equal(result.validItems[0].category, 'Umum');
  assert.equal(result.validItems[0].imageUrl, '');
  assert.deepEqual(result.validItems[0].variants, ['pcs']);
  assert.ok(result.validItems[0].description.includes('BRG-190640'));
  assert.equal(result.validItems[1].category, 'Perlengkapan Ternak');
});

test('parseProductsFromChunks streams huge wrapper JSON with unrelated sections safely', async () => {
  const bigNoise = JSON.stringify({
    hugeArray: Array.from({ length: 500 }, (_, i) => ({ tx: i, note: 'transaksi besar ' + i })),
  });
  const payload =
    '{"exportedAt":"2026-12-24T23:52:24Z","app":"KasirToko","transactions":' +
    bigNoise +
    ',"products":[' +
    '{"id":"prd-1","barcode":"BRG-001","name":"Pakan Burung Chirpy","sellPrice":25000,"stock":10,"unit":"pcs","category":"Umum","photoPath":"/data/x.jpg"},' +
    '{"id":"prd-2","barcode":"BRG-002","name":"Tempat Makan Ayam","sellPrice":500,"stock":30,"unit":"pcs","category":"Umum","photoPath":"/data/y.jpg"}' +
    ']}';

  async function* chunked(): AsyncGenerator<string> {
    const size = 37; // tiny awkward split across quotes/keys/braces
    for (let i = 0; i < payload.length; i += size) {
      yield payload.slice(i, i + size);
    }
  }

  let lastProgress = 0;
  const result = await parseProductsFromChunks(chunked(), {
    totalBytes: payload.length,
    onProgress: (p) => {
      lastProgress = p;
    },
  });

  assert.equal(lastProgress, 100);
  assert.equal(result.formatError, undefined);
  assert.equal(result.detectedSource, 'KasirToko');
  assert.equal(result.errors.length, 0);
  assert.equal(result.validItems.length, 2);
  assert.equal(result.validItems[0].name, 'Pakan Burung Chirpy');
  assert.equal(result.validItems[1].price, 500);
});

test('parseProductsFromChunks extracts all fields even when products contain huge base64 images', async () => {
  const giantBase64 = 'data:image/jpeg;base64,' + 'A'.repeat(600_000) + 'B'.repeat(600_000);
  const payload = JSON.stringify({
    exportedAt: '2026-12-24T23:52:24Z',
    app: 'KasirToko',
    products: [
      {
        id: 'prd-img-1',
        photoBase64: giantBase64,
        barcode: 'BRG-190640',
        name: 'makanan burung RACIKAN MADURA',
        costPrice: 14000,
        sellPrice: 20000,
        stock: 40,
        minStock: 5,
        unit: 'pcs',
        category: 'Umum',
        photoPath: '/data/user/0/com.kasirtoko/files/1.jpg',
      },
      {
        id: 'prd-img-2',
        barcode: 'BRG-190641',
        name: 'TEMPAT MINUM AYAM 3,8 L',
        imageData: giantBase64,
        costPrice: 12000,
        sellPrice: 18500,
        stock: 15,
        minStock: 3,
        unit: 'pcs',
        category: 'Umum',
      },
    ],
  });

  async function* chunked(): AsyncGenerator<string> {
    const size = 65536;
    for (let i = 0; i < payload.length; i += size) {
      yield payload.slice(i, i + size);
    }
  }

  const result = await parseProductsFromChunks(chunked(), {
    totalBytes: payload.length,
  });

  assert.equal(result.formatError, undefined);
  assert.equal(result.errors.length, 0);
  assert.equal(result.totalFound, 2);
  assert.equal(result.validItems.length, 2);
  assert.equal(result.strippedImagesCount, 2);
  assert.equal(result.validItems[0].name, 'makanan burung RACIKAN MADURA');
  assert.equal(result.validItems[0].price, 20000);
  assert.equal(result.validItems[0].stock, 40);
  assert.equal(result.validItems[0].imageUrl, '');
  assert.equal(result.validItems[1].name, 'TEMPAT MINUM AYAM 3,8 L');
  assert.equal(result.validItems[1].price, 18500);
  assert.equal(result.validItems[1].stock, 15);
});

test('normalizeBase64Image detects data URLs and raw base64 signatures safely', () => {
  const validDataUrl = 'data:image/jpg;base64,' + 'A'.repeat(64);
  assert.equal(
    normalizeBase64Image(validDataUrl, 'photoBase64'),
    'data:image/jpeg;base64,' + 'A'.repeat(64)
  );
  const rawJpeg = '/9j/' + 'B'.repeat(80);
  assert.equal(
    normalizeBase64Image(rawJpeg, 'foto'),
    'data:image/jpeg;base64,' + rawJpeg
  );
  const rawPng = 'iVBORw0KGgo' + 'C'.repeat(80);
  assert.equal(
    normalizeBase64Image(rawPng, 'gambar'),
    'data:image/png;base64,' + rawPng
  );
  assert.equal(normalizeBase64Image('/data/user/0/app/photo.jpg', 'photoPath'), null);
  assert.equal(isLocalDevicePath('/data/user/0/app/photo.jpg'), true);
  assert.equal(normalizeBase64Image('https://example.com/a.jpg', 'imageUrl'), null);
  assert.equal(normalizeBase64Image(rawJpeg, 'description'), null);
});

test('parseProductsFromChunks compresses and attaches embedded product photos via callback', async () => {
  const rawJpeg = '/9j/' + 'Q'.repeat(120);
  const pngDataUrl = 'data:image/png;base64,' + 'R'.repeat(120);
  const payload = JSON.stringify({
    app: 'KasirToko',
    products: [
      {
        id: 'prd-p1',
        name: 'Pakan Burung A',
        sellPrice: 20000,
        stock: 10,
        unit: 'pcs',
        category: 'Umum',
        photoBase64: rawJpeg,
        photoPath: '/data/local/1.jpg',
      },
      {
        id: 'prd-p2',
        name: 'Tempat Minum B',
        sellPrice: 25000,
        stock: 8,
        unit: 'pcs',
        category: 'Umum',
        customField: pngDataUrl,
      },
      {
        id: 'prd-p3',
        name: 'Vitamin Ayam C',
        sellPrice: 8000,
        stock: 50,
        unit: 'sachet',
        category: 'Umum',
        photoPath: '/data/local/3.jpg',
      },
    ],
  });

  const seenRawPrefixes: string[] = [];
  async function* chunked(): AsyncGenerator<string> {
    const size = 29;
    for (let i = 0; i < payload.length; i += size) {
      yield payload.slice(i, i + size);
    }
  }

  const result = await parseProductsFromChunks(chunked(), {
    totalBytes: payload.length,
    onCompressImage: async (raw) => {
      seenRawPrefixes.push(raw.slice(0, 22));
      return {
        dataUrl: 'data:image/jpeg;base64,' + 'Z'.repeat(60),
        mimeType: 'image/jpeg',
        width: 320,
        height: 240,
      };
    },
  });

  assert.equal(result.errors.length, 0);
  assert.equal(result.validItems.length, 3);
  assert.equal(result.extractedImagesCount, 2);
  assert.equal(result.skippedLocalImagesCount, 1);
  assert.equal(result.strippedImagesCount, 0);
  assert.deepEqual(seenRawPrefixes, ['data:image/jpeg;base64', 'data:image/png;base64,']);
  assert.ok(result.validItems[0].photo?.dataUrl.startsWith('data:image/jpeg;base64,'));
  assert.ok(result.validItems[1].photo?.dataUrl.startsWith('data:image/jpeg;base64,'));
  assert.equal(result.validItems[2].photo, undefined);
});

test('parseProductsJson supports Indonesian field aliases and wrapper object', () => {
  const json = JSON.stringify({
    produk: [
      {
        nama: 'Mangkuk Ramen Keramik',
        kategori: 'Keramik',
        bahan: 'Stoneware Kasongan',
        harga: 'Rp 145.000',
        stok: '12',
        varian: 'Hitam Matte, Pasir Hangat',
        deskripsi: 'Mangkuk keramik handmade cocok untuk ramen maupun sup hangat.',
        unggulan: 'ya',
        aktif: true,
      },
    ],
  });

  const result = parseProductsJson(json);
  assert.equal(result.formatError, undefined);
  assert.equal(result.errors.length, 0);
  assert.equal(result.validItems.length, 1);
  const item = result.validItems[0];
  assert.equal(item.name, 'Mangkuk Ramen Keramik');
  assert.equal(item.price, 145000);
  assert.equal(item.stock, 12);
  assert.deepEqual(item.variants, ['Hitam Matte', 'Pasir Hangat']);
  assert.equal(item.featured, true);
  assert.equal(item.active, true);
});

test('parseProductsJson reports malformed JSON and invalid structures cleanly', () => {
  assert.ok(parseProductsJson('').formatError);
  assert.ok(parseProductsJson('{bad json').formatError);
  assert.ok(parseProductsJson('{"hello":"world"}').formatError);
  assert.ok(parseProductsJson('[]').formatError);
});

test('parseProductsJson separates valid and invalid rows and deduplicates IDs', () => {
  const json = JSON.stringify([
    {
      id: 'dup-id',
      name: 'Cangkir Teh Minimalis',
      category: 'Keramik',
      material: 'Stoneware',
      price: 95000,
      stock: 5,
      variants: ['Putih'],
      description: 'Cangkir teh minimalis dengan tekstur halus dan nyaman.',
    },
    {
      id: 'dup-id',
      name: 'Cangkir Kopi Minimalis',
      category: 'Kopi & Teh',
      material: 'Stoneware',
      price: 110000,
      stock: 8,
      variants: ['Arang'],
      description: 'Cangkir kopi stoneware tahan panas buatan pengrajin lokal.',
    },
    {
      name: 'X',
      category: '',
      material: '',
      price: -500,
      stock: -2,
      variants: [],
      description: 'pendek',
    },
  ]);

  const result = parseProductsJson(json);
  assert.equal(result.totalFound, 3);
  assert.equal(result.validItems.length, 2);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].row, 3);
  assert.equal(result.validItems[0].id, 'dup-id');
  assert.equal(result.validItems[1].id, 'dup-id-2');
});

test('exportProductsToJson round-trips cleanly back into parseProductsJson', () => {
  const exported = exportProductsToJson([
    {
      id: 'tas-kerja-kulit',
      name: 'Tas Kerja Kulit Asli',
      category: 'Tas & Kulit',
      material: 'Kulit Sapi Garut',
      price: 950000,
      stock: 7,
      imageUrl: '',
      variants: ['Cokelat Tua', 'Hitam'],
      description: 'Tas kerja kulit asli muat laptop 14 inci dengan resleting kuningan.',
      featured: true,
      active: true,
    },
  ]);
  const reparsed = parseProductsJson(exported);
  assert.equal(reparsed.errors.length, 0);
  assert.equal(reparsed.validItems.length, 1);
  assert.equal(reparsed.validItems[0].name, 'Tas Kerja Kulit Asli');
});

test('parseProductsJson merges duplicate product names within the same file instead of creating two entries', () => {
  const json = JSON.stringify({
    app: 'KasirToko',
    products: [
      {
        id: 'prd-1',
        name: 'Makanan Burung Racikan Madura',
        sellPrice: 18000,
        stock: 10,
        unit: 'pcs',
        category: 'Umum',
        imageUrl: 'https://example.com/lama.jpg',
        featured: true,
      },
      {
        id: 'prd-2',
        name: '  makanan   burung racikan madura ',
        sellPrice: 22000,
        stock: 35,
        unit: 'pcs',
        category: 'Umum',
      },
    ],
  });

  const result = parseProductsJson(json);
  assert.equal(result.errors.length, 0);
  assert.equal(result.totalFound, 2);
  assert.equal(result.validItems.length, 1);
  assert.equal(result.mergedDuplicatesCount, 1);
  assert.equal(result.validItems[0].id, 'prd-1');
  assert.equal(result.validItems[0].price, 22000);
  assert.equal(result.validItems[0].stock, 35);
  // Preserves existing imageUrl and featured when duplicate row omits them
  assert.equal(result.validItems[0].imageUrl, 'https://example.com/lama.jpg');
  assert.equal(result.validItems[0].featured, true);
});

test('resolveProductMatches matches existing catalog items by normalized name even with different IDs', () => {
  assert.equal(normalizeProductNameKey('  Teko   Keramik  '), 'teko keramik');
  const existing = [
    {
      id: 'existing-teko-id',
      name: 'Teko Keramik Minimalis',
      category: 'Kopi & Teh',
      description: 'Teko seduh kopi dan teh keramik buatan studio.',
      material: 'Stoneware',
      price: 250000,
      stock: 5,
      imageUrl: 'https://example.com/teko.jpg',
      variants: ['Putih'],
      featured: true,
      active: true,
    },
  ];
  const incoming = parseProductsJson(
    JSON.stringify([
      {
        id: 'new-kasirtoko-id-99',
        name: 'teko keramik  minimalis',
        category: 'Umum',
        description: 'Produk impor baru dari backup kasir.',
        material: 'Satuan pcs',
        price: 275000,
        stock: 20,
        variants: ['pcs'],
      },
      {
        id: 'brand-new-mug',
        name: 'Cangkir Enamel Baru',
        category: 'Kopi & Teh',
        description: 'Cangkir enamel ringan untuk aktivitas harian.',
        material: 'Enamel',
        price: 85000,
        stock: 12,
        variants: ['Hijau'],
      },
    ])
  ).validItems;

  const { matches, createCount, updateCount } = resolveProductMatches(incoming, existing);
  assert.equal(updateCount, 1);
  assert.equal(createCount, 1);
  assert.equal(matches[0].action, 'update');
  assert.equal(matches[0].targetId, 'existing-teko-id');
  assert.equal(matches[1].action, 'create');
  assert.equal(matches[1].targetId, 'brand-new-mug');
});
