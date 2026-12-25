import { Product } from '../utils/validation';

export const HERO_IMAGE_URL = '/src/assets/images/hero_karsa_living_1798157066731.jpg';

export interface ShopConfigData {
  storeName: string;
  tagline: string;
  whatsappNumber: string;
  bankAccountInfo: string;
  freeShippingThreshold: number;
  defaultShippingFee: number;
}

export const DEFAULT_SHOP_CONFIG: ShopConfigData = {
  storeName: 'JOEMBE',
  tagline: 'Jualen Online Etam Muara Bengkal — belanja kebutuhan harian dan produk pilihan lokal dengan praktis.',
  whatsappNumber: '081280004512',
  bankAccountInfo: 'BCA 8010-4452-918 a.n. JOEMBE',
  freeShippingThreshold: 500_000,
  defaultShippingFee: 25_000,
};

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'dripper-server-keramik-bintik',
    name: 'Dripper & Server Keramik Bintik',
    category: 'Kopi & Teh',
    material: 'Stoneware Yogyakarta',
    price: 385_000,
    stock: 14,
    imageUrl: '/src/assets/images/prod_ceramic_pourover_1798157067550.jpg',
    description:
      'Set alat seduh manual ukuran 02 berbahan stoneware bertemperatur tinggi dengan glasir bintik pasir halus. Menjaga suhu air tetap stabil selama proses ekstraksi kopi pour-over dan dilengkapi server kaca tahan panas kapasitas 500 ml.',
    variants: ['Putih Bintik', 'Pasir Hangat', 'Set Lengkap + Filter'],
    featured: true,
    active: true,
  },
  {
    id: 'set-cangkir-stoneware-dua-warna',
    name: 'Set Cangkir Stoneware Dua Warna',
    category: 'Keramik',
    material: 'Stoneware Kasongan',
    price: 245_000,
    stock: 22,
    imageUrl: '/src/assets/images/prod_stoneware_mug_1798157067295.jpg',
    description:
      'Sepasang cangkir kopi buatan tangan dengan roda putar tradisional. Setiap cangkir berkapasitas 220 ml dengan kombinasi glasir arang matte dan pasir alami, nyaman digenggam untuk kopi pagi maupun teh sore.',
    variants: ['Pasang Arang & Pasir', 'Dua Arang Matte', 'Dua Pasir Alami'],
    featured: true,
    active: true,
  },
  {
    id: 'tas-tote-kulit-nabati-espresso',
    name: 'Tas Tote Kulit Nabati Espresso',
    category: 'Tas & Kulit',
    material: 'Kulit Sapi Full-Grain Garut',
    price: 890_000,
    stock: 6,
    imageUrl: '/src/assets/images/prod_leather_tote_1798157067869.jpg',
    description:
      'Tas jinjing harian berstruktur tegas dari kulit sapi samak nabati yang akan membentuk patina khas seiring pemakaian. Muat laptop hingga 14 inci, dilengkapi saku dalam berresleting dan paku keling kuningan padat.',
    variants: ['Espresso Gelap', 'Cokelat Tanah'],
    featured: true,
    active: true,
  },
  {
    id: 'pouch-kanvas-waxed-pinus',
    name: 'Pouch Kanvas Waxed Pinus',
    category: 'Tas & Kulit',
    material: 'Kanvas 16oz & Kuningan',
    price: 215_000,
    stock: 19,
    imageUrl: '/src/assets/images/prod_canvas_pouch_1798157067732.jpg',
    description:
      'Kantong serbaguna tahan percikan air dari kanvas tebal berlapis lilin alami dengan tarikan resleting kuningan. Cocok untuk menyimpan pengisi daya, alat tulis, perlengkapan mandi perjalanan, maupun aksesori kamera.',
    variants: ['Hijau Pinus', 'Arang Abu', 'Pasir Kering'],
    featured: false,
    active: true,
  },
  {
    id: 'lilin-kedelai-amber-cendana',
    name: 'Lilin Kedelai Amber & Cendana',
    category: 'Aroma',
    material: 'Lilin Kedelai Alami 220g',
    price: 185_000,
    stock: 28,
    imageUrl: '/src/assets/images/prod_botanical_candle_1798157068057.jpg',
    description:
      'Lilin aromaterapi tuang tangan dari 100% lilin kedelai dengan sumbu katun tanpa timbal dan tutup kayu walnut. Memadukan aroma hangat kayu cendana, akar wangi, serta sedikit sentuhan kulit jeruk segar dengan waktu bakar sekitar 45 jam.',
    variants: ['Cendana & Vetiver', 'Daun Teh & Cedar', 'Kopi & Kayu Manis'],
    featured: false,
    active: true,
  },
  {
    id: 'nampan-saji-kayu-jati-solid',
    name: 'Nampan Saji Kayu Jati Solid',
    category: 'Kayu & Rumah',
    material: 'Kayu Jati Perhutani Jepara',
    price: 320_000,
    stock: 9,
    imageUrl: '',
    description:
      'Nampan meja makan berbahan satu bilah kayu jati solid tanpa sambungan lem, diselesaikan dengan minyak makanan alami (food-grade beeswax). Dirancang presisi untuk menyajikan set seduh kopi, teh, maupun hidangan sarapan.',
    variants: ['Ukuran M (32 × 20 cm)', 'Ukuran L (42 × 26 cm)'],
    featured: false,
    active: true,
  },
];
