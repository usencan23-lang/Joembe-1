import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { Plus, Search, Store, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { AppView, Header } from './components/Header';
import { OrdersView } from './components/OrdersView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ProductVisual } from './components/ProductVisual';
import { SellerDashboard } from './components/SellerDashboard';
import {
  DEFAULT_SHOP_CONFIG,
  SEED_PRODUCTS,
  ShopConfigData,
} from './data/seedCatalog';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  fetchPublicProductImages,
  fetchPublicProducts,
  fetchPublicStores,
  fetchShopConfig,
} from './lib/storeService';
import {
  DEFAULT_STORE_ID,
  getEffectiveProductSellerId,
  getEffectiveProductStoreId,
  getEffectiveProductStoreName,
  groupCartItemsByStore,
  StoreRecord,
} from './utils/stores';
import {
  CartItem,
  filterAndSortProducts,
  formatRupiah,
  Product,
  updateCartQuantity,
  upsertCartItem,
} from './utils/validation';

const CART_STORAGE_KEY = 'karsa_goods_cart_v1';
const HEADLINE_TEXT = 'Jualen Online Etam Muara Bengkal';

function loadSavedCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('catalog');
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string>('ALL');
  const [shopConfig, setShopConfig] = useState<ShopConfigData>(DEFAULT_SHOP_CONFIG);
  const [cart, setCart] = useState<CartItem[]>(loadSavedCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Filter & search state
  const [activeCategory, setActiveCategory] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'name'>('featured');

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [toast, setToast] = useState('');
  const [typedLength, setTypedLength] = useState(HEADLINE_TEXT.length);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setTypedLength(HEADLINE_TEXT.length);
      return;
    }

    let length = 0;
    let deleting = false;
    let timer = 0;

    setTypedLength(0);

    const tick = () => {
      if (!deleting) {
        length += 1;
        setTypedLength(length);
        if (length >= HEADLINE_TEXT.length) {
          deleting = true;
          timer = window.setTimeout(tick, 2800);
          return;
        }
        timer = window.setTimeout(tick, 75);
      } else {
        length -= 1;
        setTypedLength(length);
        if (length <= 0) {
          deleting = false;
          timer = window.setTimeout(tick, 150);
          return;
        }
        timer = window.setTimeout(tick, 35);
      }
    };

    timer = window.setTimeout(tick, 250);
    return () => window.clearTimeout(timer);
  }, []);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2800);
  };

  const refreshCatalog = async () => {
    const [liveProducts, liveImages] = await Promise.all([
      fetchPublicProducts(),
      fetchPublicProductImages(),
    ]);
    if (liveProducts && liveProducts.length > 0) {
      setProducts(liveProducts);
      setProductImages(liveImages);
    } else {
      setProducts(SEED_PRODUCTS);
      setProductImages({});
    }
  };

  const refreshStores = async () => {
    const list = await fetchPublicStores();
    setStores(list);
  };

  useEffect(() => {
    testConnection();
    void refreshCatalog();
    void refreshStores();
    fetchShopConfig().then(setShopConfig);

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      const lightCart = cart.map((item) => ({
        ...item,
        imageUrl: item.imageUrl.startsWith('data:') ? '' : item.imageUrl,
      }));
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lightCart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  const storesById = useMemo(() => {
    const map: Record<string, StoreRecord> = {};
    for (const s of stores) map[s.id] = s;
    return map;
  }, [stores]);

  const activeStore =
    activeStoreId !== 'ALL' && activeStoreId !== DEFAULT_STORE_ID
      ? storesById[activeStoreId] || null
      : null;

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Berhasil masuk dengan akun Google.');
    } catch (err) {
      console.error('Sign in failed:', err);
      notify('Proses masuk dibatalkan atau gagal.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    notify('Anda telah keluar dari akun.');
  };

  const handleNavigate = (nextView: AppView, scrollTo?: string) => {
    setView(nextView);
    if (scrollTo && nextView === 'catalog') {
      window.setTimeout(() => {
        if (scrollTo === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth' });
        }
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenStorefront = (storeId: string) => {
    setActiveStoreId(storeId);
    setActiveCategory('Semua');
    handleNavigate('catalog', 'katalog');
  };

  const handleAddToCart = (product: Product, variant?: string, quantity = 1) => {
    if (product.stock <= 0) return;
    const chosenVariant = variant || product.variants[0] || 'Standar';
    const storeId = getEffectiveProductStoreId(product);
    const sellerId = getEffectiveProductSellerId(product);
    const storeName = getEffectiveProductStoreName(product, storesById, shopConfig.storeName);

    setCart((prev) =>
      upsertCartItem(prev, {
        productId: product.id,
        productName: product.name,
        category: product.category,
        variant: chosenVariant,
        unitPrice: product.price,
        imageUrl: product.imageUrl,
        quantity,
        maxStock: product.stock,
        storeId,
        storeName,
        sellerId,
      })
    );
    notify(`${product.name} ditambahkan ke keranjang.`);
  };

  const handleUpdateQty = (productId: string, variant: string, delta: number) => {
    setCart((prev) => updateCartQuantity(prev, productId, variant, delta));
  };

  const handleRemoveItem = (productId: string, variant: string) => {
    setCart((prev) => prev.filter((item) => !(item.productId === productId && item.variant === variant)));
  };

  const productsWithImages = useMemo(
    () =>
      products.map((p) =>
        p.imageUrl || !productImages[p.id]
          ? p
          : { ...p, imageUrl: productImages[p.id] }
      ),
    [products, productImages]
  );

  const storeScopedProducts = useMemo(() => {
    if (activeStoreId === 'ALL') return productsWithImages;
    return productsWithImages.filter((p) => getEffectiveProductStoreId(p) === activeStoreId);
  }, [productsWithImages, activeStoreId]);

  const visibleProducts = useMemo(
    () =>
      filterAndSortProducts(storeScopedProducts, {
        category: activeCategory,
        searchQuery,
        sortBy,
      }),
    [storeScopedProducts, activeCategory, searchQuery, sortBy]
  );

  const hydratedCart = useMemo(
    () =>
      cart.map((item) =>
        item.imageUrl || !productImages[item.productId]
          ? item
          : { ...item, imageUrl: productImages[item.productId] }
      ),
    [cart, productImages]
  );

  const cartSummary = useMemo(
    () => groupCartItemsByStore(cart, storesById, shopConfig),
    [cart, storesById, shopConfig]
  );

  const filterCategories = useMemo(() => {
    const unique = new Set<string>();
    storeScopedProducts.forEach((p) => {
      if (p.active && p.category.trim()) unique.add(p.category.trim());
    });
    return ['Semua', ...Array.from(unique)];
  }, [storeScopedProducts]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F6] text-[#171717]">
      <Header
        storeName={shopConfig.storeName}
        activeView={view}
        cartCount={cartSummary.itemCount}
        onNavigate={handleNavigate}
        onOpenCart={() => setCartOpen(true)}
      />

      <main className="flex-1">
        {view === 'catalog' && (
          <>
            {/* Top Compact Store Account & Management Bar */}
            <section className="bg-white border-b border-[#E4E4E0]">
              <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h1
                      aria-label={HEADLINE_TEXT}
                      className="relative font-serif text-xl sm:text-2xl font-semibold leading-tight [text-wrap:wrap] pr-2"
                    >
                      <span aria-hidden="true" className="invisible select-none block">
                        {HEADLINE_TEXT}
                        <span className="inline-block w-[5px]" />
                      </span>
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 block"
                      >
                        <span className="typewriter-rgb-text">
                          {HEADLINE_TEXT.slice(0, typedLength).replace(/ $/, '\u00A0')}
                        </span>
                        <span className="typewriter-rgb-caret" />
                      </span>
                    </h1>
                    <p className="mt-0.5 text-xs text-[#525252] leading-relaxed">
                      Odeh etam juelen untuk orang Muara Bengkal dan sekitarnya
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleNavigate('admin')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Store className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{user ? 'Kelola Akun Toko' : 'Buka / Kelola Toko'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('orders')}
                      className="px-3.5 py-2 text-xs font-medium text-[#171717] bg-white border border-[#E4E4E0] hover:border-[#171717] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Pesanan Saya
                    </button>
                    {!user ? (
                      <button
                        type="button"
                        onClick={handleSignIn}
                        className="px-3 py-2 text-xs font-medium text-[#525252] hover:text-[#171717] underline underline-offset-4 whitespace-nowrap cursor-pointer"
                      >
                        Masuk
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="px-3 py-2 text-xs font-medium text-[#525252] hover:text-[#171717] underline underline-offset-4 whitespace-nowrap cursor-pointer"
                      >
                        Keluar
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-Account Store Switcher */}
                <div className="pt-3 border-t border-[#EFEFEC] flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#525252] shrink-0">
                    <Store className="w-3.5 h-3.5 text-[#1B4332]" aria-hidden="true" />
                    <span>Pilih Toko:</span>
                  </div>

                  <div
                    role="group"
                    aria-label="Filter akun toko"
                    className="flex flex-wrap items-center gap-1.5 min-w-0"
                  >
                    <button
                      type="button"
                      aria-pressed={activeStoreId === 'ALL'}
                      onClick={() => {
                        setActiveStoreId('ALL');
                        setActiveCategory('Semua');
                      }}
                      className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        activeStoreId === 'ALL'
                          ? 'bg-[#171717] text-white'
                          : 'bg-[#F8F8F6] text-[#525252] border border-[#E4E4E0] hover:text-[#171717]'
                      }`}
                    >
                      Semua Toko ({stores.length + 1})
                    </button>
                    <button
                      type="button"
                      aria-pressed={activeStoreId === DEFAULT_STORE_ID}
                      onClick={() => {
                        setActiveStoreId(DEFAULT_STORE_ID);
                        setActiveCategory('Semua');
                      }}
                      className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        activeStoreId === DEFAULT_STORE_ID
                          ? 'bg-[#1B4332] text-white'
                          : 'bg-[#F8F8F6] text-[#525252] border border-[#E4E4E0] hover:text-[#171717]'
                      }`}
                    >
                      {shopConfig.storeName} Utama
                    </button>
                    {stores.map((st) => {
                      const active = activeStoreId === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setActiveStoreId(st.id);
                            setActiveCategory('Semua');
                          }}
                          className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#1B4332] text-white'
                              : 'bg-[#F8F8F6] text-[#525252] border border-[#E4E4E0] hover:text-[#171717]'
                          }`}
                        >
                          {st.storeName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeStore && (
                  <div className="p-3.5 bg-[#F8F8F6] border border-[#E4E4E0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-serif text-base font-semibold text-[#171717]">{activeStore.storeName}</p>
                      <p className="text-xs text-[#525252] mt-0.5">{activeStore.tagline}</p>
                    </div>
                    <div className="text-xs text-[#525252] sm:text-right shrink-0 space-y-0.5">
                      <p className="font-medium text-[#171717]">{activeStore.location}</p>
                      <p className="tabular-nums">
                        WA {activeStore.whatsappNumber} · Ongkir {formatRupiah(activeStore.defaultShippingFee)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Section 2: Catalog Grid */}
            <section id="katalog" className="scroll-mt-16 max-w-[1200px] mx-auto px-4 sm:px-6 py-7 sm:py-9">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                <div>
                  <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#171717]">
                    {activeStore
                      ? `Etalase ${activeStore.storeName}`
                      : activeStoreId === DEFAULT_STORE_ID
                      ? `Katalog ${shopConfig.storeName} Utama`
                      : 'Katalog Produk'}
                  </h2>
                  <p className="mt-1 text-sm text-[#525252] tabular-nums">
                    Menampilkan {visibleProducts.length} produk siap kirim
                  </p>
                </div>

                {/* Search & Sort Controls */}
                <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <label htmlFor="catalog-search" className="sr-only">Cari produk</label>
                    <input
                      id="catalog-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari produk..."
                      className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Hapus pencarian"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#737373] hover:text-[#171717] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <label htmlFor="catalog-sort" className="sr-only">Urutkan produk</label>
                  <select
                    id="catalog-sort"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="px-3 py-2 text-sm bg-white border border-[#E4E4E0] text-[#171717] focus:outline-none focus:border-[#1B4332] cursor-pointer"
                  >
                    <option value="featured">Urutkan: Unggulan</option>
                    <option value="price-asc">Harga: Terendah</option>
                    <option value="price-desc">Harga: Tertinggi</option>
                    <option value="name">Nama: A–Z</option>
                  </select>
                </div>
              </div>

              {/* Interactive Category Filter Segmented Bar */}
              <div
                role="group"
                aria-label="Filter kategori produk"
                className="flex flex-wrap items-center gap-1.5 mb-8"
              >
                {filterCategories.map((category) => {
                  const active = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setActiveCategory(category)}
                      aria-pressed={active}
                      className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1B4332] text-white'
                          : 'bg-white text-[#525252] border border-[#E4E4E0] hover:text-[#171717] hover:border-[#171717]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              {/* Product Grid */}
              {visibleProducts.length === 0 ? (
                <div className="bg-white border border-[#E4E4E0] p-12 text-center">
                  <p className="text-base font-medium text-[#171717] mb-2">
                    Belum ada produk yang cocok
                  </p>
                  <p className="text-sm text-[#525252] mb-6">
                    {activeStore
                      ? 'Toko ini belum memiliki produk aktif atau tidak ada hasil untuk filter yang dipilih.'
                      : 'Coba gunakan kata kunci lain atau tampilkan semua kategori.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStoreId('ALL');
                      setActiveCategory('Semua');
                      setSearchQuery('');
                    }}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
                  >
                    Tampilkan Semua Produk
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                  {visibleProducts.map((product) => {
                    const outOfStock = product.stock <= 0;
                    const pStoreId = getEffectiveProductStoreId(product);
                    const pStoreName = getEffectiveProductStoreName(product, storesById, shopConfig.storeName);
                    return (
                      <article
                        key={product.id}
                        className="group bg-white border border-[#E4E4E0] flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(product)}
                          aria-label={`Lihat detail ${product.name}`}
                          className="block w-full aspect-[4/3] bg-[#EFEFEC] overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B4332]"
                        >
                          <ProductVisual
                            src={product.imageUrl}
                            alt={product.name}
                            category={product.category}
                            className="transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </button>

                        <div className="p-5 flex-1 flex flex-col">
                          <div className="flex items-center gap-1.5 text-xs text-[#525252] mb-1.5">
                            <span>{product.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{outOfStock ? 'Habis' : `Stok ${product.stock}`}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedProduct(product)}
                            className="text-left text-[15px] font-semibold text-[#171717] hover:text-[#1B4332] leading-snug cursor-pointer"
                          >
                            {product.name}
                          </button>

                          <p className="mt-1 text-xs text-[#525252] line-clamp-2">
                            {product.material}
                          </p>

                          {activeStoreId === 'ALL' && (
                            <button
                              type="button"
                              onClick={() => handleOpenStorefront(pStoreId)}
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#1B4332] hover:underline w-fit cursor-pointer"
                            >
                              <Store className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{pStoreName}</span>
                            </button>
                          )}

                          <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#EFEFEC]">
                            <span className="text-[15px] font-semibold text-[#171717] tabular-nums">
                              {formatRupiah(product.price)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddToCart(product)}
                              disabled={outOfStock}
                              aria-label={`Tambah ${product.name} ke keranjang`}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171717] border border-[#E4E4E0] hover:bg-[#1B4332] hover:text-white hover:border-[#1B4332] disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-[#171717] disabled:hover:border-[#E4E4E0] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{outOfStock ? 'Habis' : 'Tambah'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 3: Community Marketplace Story & Purchase Terms */}
            <section id="cerita" className="scroll-mt-16 max-w-[1200px] mx-auto px-6 py-16 border-t border-[#E4E4E0]">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
                <div className="lg:col-span-5">
                  <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#171717]">
                    Satu wadah untuk semua toko lokal Muara Bengkal.
                  </h2>
                </div>
                <div className="lg:col-span-7 space-y-6 text-sm leading-relaxed text-[#525252]">
                  <p>
                    {shopConfig.storeName} (Jualen Online Etam Muara Bengkal) memungkinkan setiap penjual membuka akun toko sendiri dengan etalase, import data produk JSON, ongkos kirim, dan daftar pesanan terpisah.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-[#E4E4E0]">
                    <div>
                      <p className="font-semibold text-[#171717] mb-1">Akun Per Toko</p>
                      <p className="text-xs leading-relaxed">
                        Setiap akun Google dapat mengelola produk dan pesanan tokonya sendiri.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#171717] mb-1">COD & Transfer</p>
                      <p className="text-xs leading-relaxed">
                        Pesanan dan info rekening otomatis terpisah sesuai toko yang dibeli.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#171717] mb-1">Import KasirToko</p>
                      <p className="text-xs leading-relaxed">
                        Unggah daftar barang dan foto langsung dari file backup JSON toko Anda.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {view === 'checkout' && (
          <CheckoutView
            user={user}
            cart={hydratedCart}
            storesById={storesById}
            shopConfig={shopConfig}
            onBack={() => handleNavigate('catalog', 'katalog')}
            onSignIn={handleSignIn}
            onOrderSuccess={(orderLabel) => {
              setCart([]);
              notify(`${orderLabel} berhasil dibuat.`);
            }}
            onViewOrders={() => handleNavigate('orders')}
          />
        )}

        {view === 'orders' && (
          <OrdersView
            user={user}
            authReady={authReady}
            onSignIn={handleSignIn}
            onGoCatalog={() => handleNavigate('catalog', 'katalog')}
          />
        )}

        {view === 'admin' && (
          <SellerDashboard
            user={user}
            authReady={authReady}
            shopConfig={shopConfig}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onCatalogChanged={refreshCatalog}
            onStoresChanged={refreshStores}
            onConfigChanged={setShopConfig}
            onOpenStorefront={handleOpenStorefront}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E4E4E0] bg-white mt-auto">
        <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 text-sm text-[#525252]">
          <div>
            <p className="font-serif text-base font-semibold text-[#171717]">
              {shopConfig.storeName} · Jualen Online Etam Muara Bengkal
            </p>
            <p className="text-xs mt-1">
              WhatsApp {shopConfig.whatsappNumber} · {shopConfig.bankAccountInfo}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <button
              type="button"
              onClick={() => handleNavigate('catalog', 'katalog')}
              className="hover:text-[#171717] cursor-pointer"
            >
              Katalog
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('orders')}
              className="hover:text-[#171717] cursor-pointer"
            >
              Lacak Pesanan
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-[#171717] cursor-pointer"
            >
              Kelola Toko
            </button>
            <span className="text-[#737373]">© {new Date().getFullYear()} {shopConfig.storeName}</span>
          </div>
        </div>
      </footer>

      {/* Overlays */}
      <ProductDetailModal
        product={selectedProduct}
        storeName={
          selectedProduct
            ? getEffectiveProductStoreName(selectedProduct, storesById, shopConfig.storeName)
            : undefined
        }
        onOpenStore={handleOpenStorefront}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        items={hydratedCart}
        storesById={storesById}
        shopConfig={shopConfig}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onProceedCheckout={() => {
          setCartOpen(false);
          handleNavigate('checkout');
        }}
      />

      {/* Live Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-6 sm:translate-x-0 z-40 px-5 py-2.5 bg-[#171717] text-white text-xs font-medium shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
