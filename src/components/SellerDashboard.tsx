import { Download, FileJson, LogIn, LogOut, Pencil, Plus, Store, Trash2, UploadCloud } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { ShopConfigData } from '../data/seedCatalog';
import { ADMIN_EMAIL } from '../lib/firebase';
import {
  deleteProductFromFirestore,
  fetchAllOrdersForAdmin,
  fetchAllProductImagesForAdmin,
  fetchAllProductsForAdmin,
  fetchAllStoresForAdmin,
  fetchProductImagesForSeller,
  fetchProductsForSeller,
  fetchSellerOrders,
  fetchStoreByOwner,
  ImportProgress,
  importProductsToFirestore,
  OrderRecord,
  saveProductToFirestore,
  saveShopConfig,
  saveStoreProfile,
  seedInitialCatalogToFirestore,
  StoreMetaInput,
  toggleStoreActiveByAdmin,
  updateOrderStatusBySeller,
} from '../lib/storeService';
import { exportProductsToJson, ImportableProduct } from '../utils/jsonImport';
import {
  DEFAULT_STORE_ID,
  DEFAULT_STORE_LOCATION,
  slugifyStoreName,
  StoreDraftInput,
  StoreRecord,
  validateStoreDraft,
} from '../utils/stores';
import {
  formatRupiah,
  ORDER_STATUSES,
  OrderStatus,
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
  validateProductDraft,
} from '../utils/validation';
import { JsonImportPanel } from './JsonImportPanel';

interface SellerDashboardProps {
  user: User | null;
  authReady: boolean;
  shopConfig: ShopConfigData;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCatalogChanged: () => Promise<void>;
  onStoresChanged: () => Promise<void>;
  onConfigChanged: (config: ShopConfigData) => void;
  onOpenStorefront?: (storeId: string) => void;
}

type AdminTab = 'products' | 'orders' | 'settings' | 'stores';

const EMPTY_PRODUCT_FORM = {
  name: '',
  category: 'Umum' as ProductCategory,
  material: '',
  price: '150000',
  stock: '10',
  imageUrl: '',
  variantsText: 'Standar',
  description: '',
  featured: false,
  active: true,
};

const EMPTY_STORE_DRAFT: StoreDraftInput = {
  storeName: '',
  tagline: '',
  location: DEFAULT_STORE_LOCATION,
  whatsappNumber: '',
  bankAccountInfo: '',
  freeShippingThreshold: 150_000,
  defaultShippingFee: 15_000,
  active: true,
};

export function SellerDashboard({
  user,
  authReady,
  shopConfig,
  onSignIn,
  onSignOut,
  onCatalogChanged,
  onStoresChanged,
  onConfigChanged,
  onOpenStorefront,
}: SellerDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('products');
  const [ownStore, setOwnStore] = useState<StoreRecord | null>(null);
  const [allStores, setAllStores] = useState<StoreRecord[]>([]);
  const [storeChecked, setStoreChecked] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Store registration / settings form
  const [storeDraft, setStoreDraft] = useState<StoreDraftInput>(EMPTY_STORE_DRAFT);
  const [storeErrors, setStoreErrors] = useState<Record<string, string>>({});

  // Product editor & JSON import state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [productErrors, setProductErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);

  // Order tracking edits
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, OrderStatus>>({});

  // Admin platform config form
  const [configDraft, setConfigDraft] = useState<ShopConfigData>(shopConfig);

  const isAdminUser = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  useEffect(() => {
    setConfigDraft(shopConfig);
  }, [shopConfig]);

  const activeStoreMeta: StoreMetaInput | undefined = user
    ? isAdminUser
      ? {
          storeId: DEFAULT_STORE_ID,
          storeName: shopConfig.storeName,
          ownerId: user.uid,
          isDefaultStore: true,
        }
      : ownStore
      ? {
          storeId: ownStore.id,
          storeName: ownStore.storeName,
          ownerId: user.uid,
          isDefaultStore: false,
        }
      : undefined
    : undefined;

  const loadSellerContext = async () => {
    if (!authReady || !user) {
      setOwnStore(null);
      setAllStores([]);
      setProducts([]);
      setProductImages({});
      setOrders([]);
      setStoreChecked(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      if (isAdminUser) {
        const [prodList, imgMap, orderList, storeList] = await Promise.all([
          fetchAllProductsForAdmin(),
          fetchAllProductImagesForAdmin(),
          fetchAllOrdersForAdmin(),
          fetchAllStoresForAdmin(),
        ]);
        setProducts(prodList);
        setProductImages(imgMap);
        setOrders(orderList);
        setAllStores(storeList);
        setOwnStore(null);
        setStoreChecked(true);
        const tMap: Record<string, string> = {};
        const sMap: Record<string, OrderStatus> = {};
        orderList.forEach((o) => {
          tMap[o.id] = o.trackingNumber;
          sMap[o.id] = o.status;
        });
        setTrackingDrafts(tMap);
        setStatusDrafts(sMap);
      } else {
        const foundStore = await fetchStoreByOwner(user.uid);
        setOwnStore(foundStore);
        setStoreChecked(true);
        if (foundStore) {
          setStoreDraft({
            storeName: foundStore.storeName,
            tagline: foundStore.tagline,
            location: foundStore.location,
            whatsappNumber: foundStore.whatsappNumber,
            bankAccountInfo: foundStore.bankAccountInfo,
            freeShippingThreshold: foundStore.freeShippingThreshold,
            defaultShippingFee: foundStore.defaultShippingFee,
            active: foundStore.active,
          });
          const [prodList, imgMap, orderList] = await Promise.all([
            fetchProductsForSeller(user.uid),
            fetchProductImagesForSeller(user.uid),
            fetchSellerOrders(user.uid),
          ]);
          setProducts(prodList);
          setProductImages(imgMap);
          setOrders(orderList);
          const tMap: Record<string, string> = {};
          const sMap: Record<string, OrderStatus> = {};
          orderList.forEach((o) => {
            tMap[o.id] = o.trackingNumber;
            sMap[o.id] = o.status;
          });
          setTrackingDrafts(tMap);
          setStatusDrafts(sMap);
        } else {
          setProducts([]);
          setProductImages({});
          setOrders([]);
          setStoreDraft((prev) => ({
            ...prev,
            storeName: prev.storeName || (user.displayName ? `Toko ${user.displayName.split(' ')[0]}` : ''),
          }));
        }
      }
    } catch (err) {
      console.error(err);
      setError('Gagal memuat data akun toko dari Firestore.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSellerContext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid, isAdminUser]);

  const showToast = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const handleRegisterOrSaveStore = async (event: FormEvent, isNew: boolean) => {
    event.preventDefault();
    if (!user) return;
    if (!user.emailVerified) {
      setError('Email Google Anda belum terverifikasi. Gunakan akun Google terverifikasi untuk membuka toko.');
      return;
    }

    const validation = validateStoreDraft(storeDraft);
    if (Object.keys(validation).length > 0) {
      setStoreErrors(validation);
      return;
    }
    setStoreErrors({});
    setSaving(true);
    setError('');
    try {
      const saved = await saveStoreProfile(user.uid, storeDraft, isNew);
      setOwnStore(saved);
      await onStoresChanged();
      if (isNew) {
        await loadSellerContext();
        showToast(`Akun toko "${saved.storeName}" berhasil dibuat.`);
      } else {
        showToast('Pengaturan toko Anda berhasil diperbarui.');
      }
    } catch (err) {
      console.error(err);
      setError(
        isNew
          ? 'Gagal mendaftarkan akun toko. Periksa kembali isian formulir dan koneksi Anda.'
          : 'Gagal menyimpan perubahan profil toko.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSeedCatalog = async () => {
    setSaving(true);
    setError('');
    try {
      const existingIds = new Set(products.map((p) => p.id));
      const count = await seedInitialCatalogToFirestore(existingIds);
      await loadSellerContext();
      await onCatalogChanged();
      showToast(`${count} produk awal berhasil disinkronkan ke Firestore.`);
    } catch (err) {
      console.error(err);
      setError('Gagal menyinkronkan katalog awal.');
    } finally {
      setSaving(false);
    }
  };

  const openNewProduct = () => {
    setEditingId(null);
    setProductForm(EMPTY_PRODUCT_FORM);
    setProductErrors({});
    setShowEditor(true);
  };

  const openEditProduct = (product: Product) => {
    setEditingId(product.id);
    setProductForm({
      name: product.name,
      category: product.category,
      material: product.material,
      price: String(product.price),
      stock: String(product.stock),
      imageUrl: product.imageUrl,
      variantsText: product.variants.join(', '),
      description: product.description,
      featured: product.featured,
      active: product.active,
    });
    setProductErrors({});
    setShowEditor(true);
  };

  const handleSaveProduct = async (event: FormEvent) => {
    event.preventDefault();
    const variants = productForm.variantsText
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    const price = Number(productForm.price);
    const stock = Number(productForm.stock);

    const validation = validateProductDraft({
      name: productForm.name,
      category: productForm.category,
      description: productForm.description,
      material: productForm.material,
      price,
      stock,
      imageUrl: productForm.imageUrl,
      variants,
    });

    if (Object.keys(validation).length > 0) {
      setProductErrors(validation);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await saveProductToFirestore(
        {
          name: productForm.name,
          category: productForm.category,
          material: productForm.material,
          description: productForm.description,
          price,
          stock,
          imageUrl: productForm.imageUrl,
          variants,
          featured: productForm.featured,
          active: productForm.active,
        },
        editingId || undefined,
        Boolean(editingId && productImages[editingId]),
        activeStoreMeta
      );
      setShowEditor(false);
      await loadSellerContext();
      await onCatalogChanged();
      showToast(editingId ? 'Produk berhasil diperbarui.' : 'Produk baru berhasil ditambahkan.');
    } catch (err) {
      console.error(err);
      setError('Gagal menyimpan produk ke database.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setError('');
    try {
      await deleteProductFromFirestore(product.id);
      await loadSellerContext();
      await onCatalogChanged();
      showToast(`Produk "${product.name}" telah dihapus.`);
    } catch (err) {
      console.error(err);
      setError('Gagal menghapus produk.');
    }
  };

  const handleImportJson = async (items: ImportableProduct[]) => {
    setSaving(true);
    setImportProgress({ saved: 0, total: items.length, phase: 'products' });
    setError('');
    try {
      const { createdCount, updatedCount, imagesCount } = await importProductsToFirestore(
        items,
        (progress) => {
          setImportProgress(progress);
        },
        products,
        activeStoreMeta
      );
      setShowJsonImport(false);
      await loadSellerContext();
      await onCatalogChanged();
      const parts: string[] = [];
      if (createdCount > 0) parts.push(`${createdCount} produk baru`);
      if (updatedCount > 0) parts.push(`${updatedCount} produk diperbarui`);
      if (imagesCount > 0) parts.push(`${imagesCount} foto`);
      showToast(`${parts.join(', ')} tersimpan.`);
    } catch (err) {
      console.error(err);
      setError('Gagal mengimport data produk ke Firestore. Pastikan aturan keamanan dan koneksi aktif.');
    } finally {
      setSaving(false);
      setImportProgress(null);
    }
  };

  const handleExportJson = () => {
    const json = exportProductsToJson(products);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = ownStore ? ownStore.slug : slugifyStoreName(shopConfig.storeName);
    link.download = `katalog-${slug}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`${products.length} produk berhasil diekspor ke JSON.`);
  };

  const handleUpdateOrder = async (orderId: string) => {
    const status = statusDrafts[orderId];
    const tracking = trackingDrafts[orderId] || '';
    setError('');
    try {
      await updateOrderStatusBySeller(orderId, status, tracking);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status, trackingNumber: tracking } : o))
      );
      showToast('Status pesanan berhasil diperbarui.');
    } catch (err) {
      console.error(err);
      setError('Gagal memperbarui status pesanan. Pesanan yang sudah Selesai/Dibatalkan tidak dapat diubah lagi.');
    }
  };

  const handleSaveConfig = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await saveShopConfig(configDraft);
      onConfigChanged(configDraft);
      showToast('Pengaturan toko utama berhasil disimpan.');
    } catch (err) {
      console.error(err);
      setError('Gagal menyimpan pengaturan toko.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStoreActive = async (store: StoreRecord) => {
    setError('');
    try {
      await toggleStoreActiveByAdmin(store, !store.active);
      setAllStores((prev) =>
        prev.map((s) => (s.id === store.id ? { ...s, active: !store.active } : s))
      );
      await onStoresChanged();
      showToast(`Toko "${store.storeName}" ${!store.active ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err) {
      console.error(err);
      setError('Gagal memperbarui status toko.');
    }
  };

  // ---- State 1: Signed Out ----
  if (!user) {
    return (
      <section className="max-w-[960px] mx-auto px-6 py-12 space-y-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#171717] mb-3">
            Akun Toko & Penjual
          </h1>
          <p className="text-sm text-[#525252] max-w-2xl leading-relaxed">
            Setiap akun Google dapat membuka toko sendiri di JOEMBE — lengkap dengan katalog produk terpisah, import file JSON (termasuk backup KasirToko & foto produk), pengaturan ongkir, dan pesanan pelanggan tersendiri.
          </p>
        </div>

        <div className="bg-white border border-[#E4E4E0] p-8 sm:p-10 space-y-6">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#171717] mb-2">
              Masuk atau Buka Toko Baru
            </h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              Masuk dengan akun Google Anda untuk mendaftarkan toko baru atau mengelola toko yang sudah aktif. Data produk dan pesanan antar toko dipisahkan secara aman.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk dengan Google</span>
            </button>
            <button
              type="button"
              onClick={() => setShowJsonImport((prev) => !prev)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#171717] bg-white border border-[#E4E4E0] hover:border-[#171717] transition-colors cursor-pointer"
            >
              <FileJson className="w-4 h-4" />
              <span>{showJsonImport ? 'Tutup Import JSON' : 'Cek File JSON'}</span>
            </button>
          </div>
        </div>

        {showJsonImport && (
          <JsonImportPanel
            isAdmin={false}
            importing={saving}
            onClose={() => setShowJsonImport(false)}
            onConfirmImport={handleImportJson}
            onSignIn={onSignIn}
          />
        )}
      </section>
    );
  }

  // ---- State 2: Signed In, Non-Admin, Loading store lookup ----
  if (!isAdminUser && (!storeChecked || (loading && !ownStore))) {
    return (
      <section className="max-w-[960px] mx-auto px-6 py-12">
        <div className="bg-white border border-[#E4E4E0] p-8 text-sm text-[#525252]">
          Memeriksa data akun toko Anda...
        </div>
      </section>
    );
  }

  // ---- State 3: Signed In, Non-Admin, NO store yet -> Onboarding Form ----
  if (!isAdminUser && !ownStore) {
    return (
      <section className="max-w-[780px] mx-auto px-6 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1B4332] mb-2">Pendaftaran Penjual</p>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#171717]">
              Buka Akun Toko Anda
            </h1>
            <p className="mt-2 text-sm text-[#525252] leading-relaxed">
              Masuk sebagai <span className="font-medium text-[#171717]">{user.email}</span>. Lengkapi profil toko sekali untuk mulai berjualan produk Anda sendiri di JOEMBE.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#525252] border border-[#E4E4E0] bg-white hover:text-[#171717] shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Ganti Akun</span>
          </button>
        </div>

        {error && (
          <div className="px-4 py-3 text-sm bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]" role="alert">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => void handleRegisterOrSaveStore(e, true)}
          noValidate
          className="bg-white border border-[#E4E4E0] p-6 sm:p-8 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-store-name" className="block text-xs font-medium text-[#171717] mb-1.5">
                Nama Toko
              </label>
              <input
                id="new-store-name"
                type="text"
                value={storeDraft.storeName}
                onChange={(e) => setStoreDraft({ ...storeDraft, storeName: e.target.value })}
                placeholder="Contoh: Warung Etam Berkah"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.storeName && <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.storeName}</p>}
            </div>

            <div>
              <label htmlFor="new-store-location" className="block text-xs font-medium text-[#171717] mb-1.5">
                Lokasi / Wilayah
              </label>
              <input
                id="new-store-location"
                type="text"
                value={storeDraft.location}
                onChange={(e) => setStoreDraft({ ...storeDraft, location: e.target.value })}
                placeholder="Contoh: Muara Bengkal Ulu"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.location && <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.location}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="new-store-tagline" className="block text-xs font-medium text-[#171717] mb-1.5">
              Deskripsi Singkat Toko
            </label>
            <input
              id="new-store-tagline"
              type="text"
              value={storeDraft.tagline}
              onChange={(e) => setStoreDraft({ ...storeDraft, tagline: e.target.value })}
              placeholder="Contoh: Sembako, pakan ternak, dan kebutuhan harian siap antar."
              className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
            />
            {storeErrors.tagline && <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.tagline}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-store-wa" className="block text-xs font-medium text-[#171717] mb-1.5">
                Nomor WhatsApp Toko
              </label>
              <input
                id="new-store-wa"
                type="tel"
                value={storeDraft.whatsappNumber}
                onChange={(e) => setStoreDraft({ ...storeDraft, whatsappNumber: e.target.value })}
                placeholder="081255551234"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.whatsappNumber && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.whatsappNumber}</p>
              )}
            </div>

            <div>
              <label htmlFor="new-store-bank" className="block text-xs font-medium text-[#171717] mb-1.5">
                Rekening Transfer (Opsional)
              </label>
              <input
                id="new-store-bank"
                type="text"
                value={storeDraft.bankAccountInfo}
                onChange={(e) => setStoreDraft({ ...storeDraft, bankAccountInfo: e.target.value })}
                placeholder="BRI 0011-2233-44 a.n. Nama Anda"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.bankAccountInfo && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.bankAccountInfo}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-store-free" className="block text-xs font-medium text-[#171717] mb-1.5">
                Minimal Gratis Ongkir (Rp)
              </label>
              <input
                id="new-store-free"
                type="number"
                min={0}
                value={storeDraft.freeShippingThreshold}
                onChange={(e) =>
                  setStoreDraft({ ...storeDraft, freeShippingThreshold: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.freeShippingThreshold && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.freeShippingThreshold}</p>
              )}
            </div>
            <div>
              <label htmlFor="new-store-ship" className="block text-xs font-medium text-[#171717] mb-1.5">
                Ongkos Kirim Standar (Rp)
              </label>
              <input
                id="new-store-ship"
                type="number"
                min={0}
                value={storeDraft.defaultShippingFee}
                onChange={(e) =>
                  setStoreDraft({ ...storeDraft, defaultShippingFee: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.defaultShippingFee && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.defaultShippingFee}</p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Store className="w-4 h-4" />
            <span>{saving ? 'Mendaftarkan Toko...' : 'Buat Akun Toko'}</span>
          </button>
        </form>
      </section>
    );
  }

  // ---- State 4: Active Store Owner OR Platform Admin Dashboard ----
  const displayStoreName = isAdminUser ? `${shopConfig.storeName} (Admin Utama)` : ownStore!.storeName;
  const totalRevenue = orders
    .filter((o) => o.status !== 'Dibatalkan')
    .reduce((sum, o) => sum + o.total, 0);
  const pendingOrdersCount = orders.filter((o) => o.status === 'Menunggu Konfirmasi').length;

  const tabs: { id: AdminTab; label: string }[] = isAdminUser
    ? [
        { id: 'products', label: 'Produk' },
        { id: 'orders', label: 'Pesanan' },
        { id: 'stores', label: `Daftar Toko (${allStores.length})` },
        { id: 'settings', label: 'Pengaturan Toko' },
      ]
    : [
        { id: 'products', label: 'Produk' },
        { id: 'orders', label: 'Pesanan' },
        { id: 'settings', label: 'Pengaturan Toko' },
      ];

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-10 sm:py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-medium text-[#1B4332] mb-1">
            {isAdminUser ? 'Panel Admin Platform' : ownStore!.active ? 'Toko Aktif' : 'Toko Tutup Sementara'}
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#171717]">
            {displayStoreName}
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            {user.email}
            {!isAdminUser && ownStore ? ` · ${ownStore.location}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenStorefront && (
            <button
              type="button"
              onClick={() => onOpenStorefront(isAdminUser ? DEFAULT_STORE_ID : ownStore!.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#171717] border border-[#E4E4E0] bg-white hover:border-[#171717] transition-colors cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Lihat Etalase</span>
            </button>
          )}
          {isAdminUser && (
            <button
              type="button"
              onClick={handleSeedCatalog}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#171717] border border-[#E4E4E0] bg-white hover:border-[#171717] transition-colors cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Sinkronkan Katalog Awal</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#525252] border border-[#E4E4E0] bg-white hover:text-[#171717] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-[#E4E4E0] p-5">
          <p className="text-xs text-[#525252]">Total Produk</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#171717] tabular-nums">{products.length}</p>
        </div>
        <div className="bg-white border border-[#E4E4E0] p-5">
          <p className="text-xs text-[#525252]">Pesanan Masuk</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#171717] tabular-nums">{orders.length}</p>
        </div>
        <div className="bg-white border border-[#E4E4E0] p-5">
          <p className="text-xs text-[#525252]">Perlu Konfirmasi</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#1B4332] tabular-nums">{pendingOrdersCount}</p>
        </div>
        <div className="bg-white border border-[#E4E4E0] p-5">
          <p className="text-xs text-[#525252]">Omzet Aktif</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#171717] tabular-nums">{formatRupiah(totalRevenue)}</p>
        </div>
      </div>

      {notice && (
        <div className="mb-6 px-4 py-3 text-sm bg-[#1B4332]/10 text-[#1B4332] border border-[#1B4332]/20" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-6 px-4 py-3 text-sm bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]" role="alert">
          {error}
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-4 mb-6 border-b border-[#E4E4E0]">
        <div role="tablist" aria-label="Menu Kelola Toko" className="flex items-center gap-6 overflow-x-auto">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'border-[#1B4332] text-[#171717]'
                  : 'border-transparent text-[#525252] hover:text-[#171717]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'products' && (
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <button
              type="button"
              onClick={() => {
                setShowEditor(false);
                setShowJsonImport((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#171717] bg-white border border-[#E4E4E0] hover:border-[#171717] transition-colors cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
            {products.length > 0 && (
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#525252] bg-white border border-[#E4E4E0] hover:text-[#171717] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowJsonImport(false);
                openNewProduct();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Produk</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E4E4E0] p-8 text-sm text-[#525252]">
          Memuat data dari Firestore...
        </div>
      ) : tab === 'products' ? (
        <div className="space-y-6">
          {showJsonImport && (
            <JsonImportPanel
              isAdmin={true}
              existingProducts={products}
              storeScope={
                activeStoreMeta
                  ? { storeId: activeStoreMeta.storeId, isDefaultStore: activeStoreMeta.isDefaultStore }
                  : undefined
              }
              importing={saving}
              importProgress={importProgress}
              onClose={() => setShowJsonImport(false)}
              onConfirmImport={handleImportJson}
              onSignIn={onSignIn}
            />
          )}
          {showEditor && (
            <form
              onSubmit={handleSaveProduct}
              className="bg-white border border-[#E4E4E0] p-6 space-y-4"
            >
              <h2 className="font-serif text-xl font-semibold text-[#171717]">
                {editingId ? 'Ubah Produk' : 'Produk Baru'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prod-name" className="block text-xs font-medium text-[#171717] mb-1">
                    Nama Produk
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
                  />
                  {productErrors.name && <p className="text-xs text-[#991B1B] mt-1">{productErrors.name}</p>}
                </div>
                <div>
                  <label htmlFor="prod-category" className="block text-xs font-medium text-[#171717] mb-1">
                    Kategori
                  </label>
                  <input
                    id="prod-category"
                    type="text"
                    list="category-suggestions"
                    value={productForm.category}
                    onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                    placeholder="Contoh: Umum, Keramik, Pakan"
                    className="w-full px-3 py-2 text-sm border border-[#E4E4E0] bg-white focus:outline-none focus:border-[#1B4332]"
                  />
                  <datalist id="category-suggestions">
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                    <option value="Umum" />
                  </datalist>
                  {productErrors.category && <p className="text-xs text-[#991B1B] mt-1">{productErrors.category}</p>}
                </div>
                <div>
                  <label htmlFor="prod-material" className="block text-xs font-medium text-[#171717] mb-1">
                    Material / Asal
                  </label>
                  <input
                    id="prod-material"
                    type="text"
                    value={productForm.material}
                    onChange={(e) => setProductForm({ ...productForm, material: e.target.value })}
                    placeholder="Contoh: Kemasan 1 kg / Lokal"
                    className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
                  />
                  {productErrors.material && <p className="text-xs text-[#991B1B] mt-1">{productErrors.material}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prod-price" className="block text-xs font-medium text-[#171717] mb-1">
                      Harga (Rp)
                    </label>
                    <input
                      id="prod-price"
                      type="number"
                      min={0}
                      value={productForm.price}
                      onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
                    />
                    {productErrors.price && <p className="text-xs text-[#991B1B] mt-1">{productErrors.price}</p>}
                  </div>
                  <div>
                    <label htmlFor="prod-stock" className="block text-xs font-medium text-[#171717] mb-1">
                      Stok
                    </label>
                    <input
                      id="prod-stock"
                      type="number"
                      min={0}
                      value={productForm.stock}
                      onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
                    />
                    {productErrors.stock && <p className="text-xs text-[#991B1B] mt-1">{productErrors.stock}</p>}
                  </div>
                </div>
                <div>
                  <label htmlFor="prod-variants" className="block text-xs font-medium text-[#171717] mb-1">
                    Varian / Satuan (pisahkan koma)
                  </label>
                  <input
                    id="prod-variants"
                    type="text"
                    value={productForm.variantsText}
                    onChange={(e) => setProductForm({ ...productForm, variantsText: e.target.value })}
                    placeholder="Standar, 500g, 1kg"
                    className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
                  />
                  {productErrors.variants && <p className="text-xs text-[#991B1B] mt-1">{productErrors.variants}</p>}
                </div>
                <div>
                  <label htmlFor="prod-image" className="block text-xs font-medium text-[#171717] mb-1">
                    Path / URL Gambar (Opsional)
                  </label>
                  <input
                    id="prod-image"
                    type="text"
                    value={productForm.imageUrl}
                    onChange={(e) => setProductForm({ ...productForm, imageUrl: e.target.value })}
                    placeholder="/src/assets/images/..."
                    className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="prod-desc" className="block text-xs font-medium text-[#171717] mb-1">
                  Deskripsi Produk
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
                />
                {productErrors.description && <p className="text-xs text-[#991B1B] mt-1">{productErrors.description}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-6 text-xs text-[#171717]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.featured}
                    onChange={(e) => setProductForm({ ...productForm, featured: e.target.checked })}
                  />
                  <span>Tampilkan sebagai produk unggulan</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.active}
                    onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })}
                  />
                  <span>Aktif di etalase publik</span>
                </label>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="px-4 py-2 text-sm text-[#525252] border border-[#E4E4E0] hover:text-[#171717] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          {products.length === 0 ? (
            <div className="bg-white border border-[#E4E4E0] p-8 text-center">
              <p className="text-sm font-medium text-[#171717] mb-2">
                Belum ada produk di toko ini
              </p>
              <p className="text-xs text-[#525252] mb-5">
                {isAdminUser
                  ? 'Klik Sinkronkan Katalog Awal, Import JSON, atau Tambah Produk untuk mulai mengisi katalog.'
                  : 'Klik Import JSON untuk memasukkan daftar produk dari KasirToko atau klik Tambah Produk.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto bg-white border border-[#E4E4E0]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E4E4E0] bg-[#F8F8F6] text-xs text-[#525252]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Produk</th>
                    {isAdminUser && <th className="py-3 px-4 font-medium">Toko</th>}
                    <th className="py-3 px-4 font-medium">Kategori</th>
                    <th className="py-3 px-4 font-medium text-right">Harga</th>
                    <th className="py-3 px-4 font-medium text-right">Stok</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E0]">
                  {products.map((product) => {
                    const thumbSrc = product.imageUrl || productImages[product.id];
                    return (
                      <tr key={product.id} className="hover:bg-[#F8F8F6]/70">
                        <td className="py-3 px-4 font-medium text-[#171717]">
                          <div className="flex items-center gap-3">
                            {thumbSrc ? (
                              <img
                                src={thumbSrc}
                                alt={product.name}
                                className="w-10 h-10 object-cover bg-[#EFEFEC] border border-[#E4E4E0] shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 bg-[#F8F8F6] border border-[#E4E4E0] shrink-0" aria-hidden="true" />
                            )}
                            <span>{product.name}</span>
                          </div>
                        </td>
                        {isAdminUser && (
                          <td className="py-3.5 px-4 text-xs text-[#525252]">
                            {product.storeName || shopConfig.storeName}
                          </td>
                        )}
                        <td className="py-3.5 px-4 text-[#525252]">{product.category}</td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[#171717]">
                          {formatRupiah(product.price)}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[#171717]">
                          {product.stock}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#525252]">
                          {product.active ? 'Aktif' : 'Disembunyikan'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditProduct(product)}
                              aria-label={`Ubah ${product.name}`}
                              className="p-1.5 text-[#525252] hover:text-[#171717] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(product)}
                              aria-label={`Hapus ${product.name}`}
                              className="p-1.5 text-[#525252] hover:text-[#991B1B] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'orders' ? (
        orders.length === 0 ? (
          <div className="bg-white border border-[#E4E4E0] p-8 text-sm text-[#525252] text-center">
            Belum ada pesanan pelanggan yang masuk untuk toko ini.
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const isTerminal =
                !isAdminUser && (order.status === 'Selesai' || order.status === 'Dibatalkan');
              return (
                <div key={order.id} className="bg-white border border-[#E4E4E0] p-6 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#525252] tabular-nums">
                        <span className="font-semibold text-[#171717]">{order.orderNumber}</span>
                        {' '}· <span className="font-medium text-[#1B4332]">{order.storeName}</span>
                        {' '}· {order.paymentMethod} · {order.city}
                      </p>
                      <p className="text-sm font-medium text-[#171717] mt-1">
                        {order.customerName} ({order.phone})
                      </p>
                      <p className="text-xs text-[#525252] mt-0.5">
                        {order.address}, {order.city} {order.postalCode}
                      </p>
                    </div>
                    <div className="text-left md:text-right">
                      <span className="block text-xs text-[#525252]">{order.itemCount} unit</span>
                      <span className="block text-base font-semibold text-[#171717] tabular-nums">
                        {formatRupiah(order.total)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#E4E4E0] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label htmlFor={`status-${order.id}`} className="block text-xs font-medium text-[#171717] mb-1">
                        Status Pesanan
                      </label>
                      <select
                        id={`status-${order.id}`}
                        disabled={isTerminal}
                        value={statusDrafts[order.id] || order.status}
                        onChange={(e) =>
                          setStatusDrafts((prev) => ({
                            ...prev,
                            [order.id]: e.target.value as OrderStatus,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-[#E4E4E0] bg-white disabled:opacity-60 focus:outline-none focus:border-[#1B4332]"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`resi-${order.id}`} className="block text-xs font-medium text-[#171717] mb-1">
                        Nomor Resi Pengiriman
                      </label>
                      <input
                        id={`resi-${order.id}`}
                        type="text"
                        disabled={isTerminal}
                        value={trackingDrafts[order.id] ?? order.trackingNumber}
                        onChange={(e) =>
                          setTrackingDrafts((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                        placeholder="Contoh: JNE123456789"
                        className="w-full px-3 py-2 text-sm border border-[#E4E4E0] disabled:opacity-60 focus:outline-none focus:border-[#1B4332]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isTerminal}
                      onClick={() => handleUpdateOrder(order.id)}
                      className="py-2 px-4 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isTerminal ? 'Pesanan Selesai' : 'Simpan Status'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'stores' && isAdminUser ? (
        allStores.length === 0 ? (
          <div className="bg-white border border-[#E4E4E0] p-8 text-sm text-[#525252] text-center">
            Belum ada akun toko penjual lain yang terdaftar. Pengguna lain dapat membuka toko sendiri melalui menu Kelola Toko.
          </div>
        ) : (
          <div className="overflow-x-auto bg-white border border-[#E4E4E0]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E4E4E0] bg-[#F8F8F6] text-xs text-[#525252]">
                <tr>
                  <th className="py-3 px-4 font-medium">Nama Toko</th>
                  <th className="py-3 px-4 font-medium">Lokasi</th>
                  <th className="py-3 px-4 font-medium">WhatsApp</th>
                  <th className="py-3 px-4 font-medium text-right">Ongkir</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E0]">
                {allStores.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F8F8F6]/70">
                    <td className="py-3.5 px-4 font-medium text-[#171717]">
                      <span>{st.storeName}</span>
                      <span className="block text-xs text-[#525252] font-normal truncate max-w-[260px]">
                        {st.tagline}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#525252]">{st.location}</td>
                    <td className="py-3.5 px-4 text-xs text-[#525252] tabular-nums">{st.whatsappNumber}</td>
                    <td className="py-3.5 px-4 text-xs text-right tabular-nums text-[#171717]">
                      {formatRupiah(st.defaultShippingFee)}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span className={st.active ? 'text-[#1B4332] font-medium' : 'text-[#991B1B]'}>
                        {st.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleToggleStoreActive(st)}
                        className="px-3 py-1.5 text-xs font-medium text-[#171717] border border-[#E4E4E0] hover:border-[#171717] cursor-pointer"
                      >
                        {st.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : isAdminUser ? (
        <form onSubmit={handleSaveConfig} className="bg-white border border-[#E4E4E0] p-6 sm:p-8 max-w-2xl space-y-4">
          <div>
            <label htmlFor="cfg-name" className="block text-xs font-medium text-[#171717] mb-1">
              Nama Platform / Toko Utama
            </label>
            <input
              id="cfg-name"
              type="text"
              value={configDraft.storeName}
              onChange={(e) => setConfigDraft({ ...configDraft, storeName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
          <div>
            <label htmlFor="cfg-tagline" className="block text-xs font-medium text-[#171717] mb-1">
              Deskripsi Singkat Toko Utama
            </label>
            <input
              id="cfg-tagline"
              type="text"
              value={configDraft.tagline}
              onChange={(e) => setConfigDraft({ ...configDraft, tagline: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-wa" className="block text-xs font-medium text-[#171717] mb-1">
                Nomor WhatsApp Toko
              </label>
              <input
                id="cfg-wa"
                type="text"
                value={configDraft.whatsappNumber}
                onChange={(e) => setConfigDraft({ ...configDraft, whatsappNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div>
              <label htmlFor="cfg-bank" className="block text-xs font-medium text-[#171717] mb-1">
                Info Rekening Transfer
              </label>
              <input
                id="cfg-bank"
                type="text"
                value={configDraft.bankAccountInfo}
                onChange={(e) => setConfigDraft({ ...configDraft, bankAccountInfo: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-free" className="block text-xs font-medium text-[#171717] mb-1">
                Minimal Gratis Ongkir (Rp)
              </label>
              <input
                id="cfg-free"
                type="number"
                min={0}
                value={configDraft.freeShippingThreshold}
                onChange={(e) =>
                  setConfigDraft({ ...configDraft, freeShippingThreshold: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div>
              <label htmlFor="cfg-ship" className="block text-xs font-medium text-[#171717] mb-1">
                Ongkos Kirim Standar (Rp)
              </label>
              <input
                id="cfg-ship"
                type="number"
                min={0}
                value={configDraft.defaultShippingFee}
                onChange={(e) =>
                  setConfigDraft({ ...configDraft, defaultShippingFee: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => void handleRegisterOrSaveStore(e, false)}
          noValidate
          className="bg-white border border-[#E4E4E0] p-6 sm:p-8 max-w-2xl space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="store-name" className="block text-xs font-medium text-[#171717] mb-1">
                Nama Toko
              </label>
              <input
                id="store-name"
                type="text"
                value={storeDraft.storeName}
                onChange={(e) => setStoreDraft({ ...storeDraft, storeName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.storeName && <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.storeName}</p>}
            </div>
            <div>
              <label htmlFor="store-location" className="block text-xs font-medium text-[#171717] mb-1">
                Lokasi / Wilayah
              </label>
              <input
                id="store-location"
                type="text"
                value={storeDraft.location}
                onChange={(e) => setStoreDraft({ ...storeDraft, location: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.location && <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.location}</p>}
            </div>
          </div>
          <div>
            <label htmlFor="store-tagline" className="block text-xs font-medium text-[#171717] mb-1">
              Deskripsi Singkat Toko
            </label>
            <input
              id="store-tagline"
              type="text"
              value={storeDraft.tagline}
              onChange={(e) => setStoreDraft({ ...storeDraft, tagline: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
            />
            {storeErrors.tagline && <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.tagline}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="store-wa" className="block text-xs font-medium text-[#171717] mb-1">
                Nomor WhatsApp Toko
              </label>
              <input
                id="store-wa"
                type="tel"
                value={storeDraft.whatsappNumber}
                onChange={(e) => setStoreDraft({ ...storeDraft, whatsappNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.whatsappNumber && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.whatsappNumber}</p>
              )}
            </div>
            <div>
              <label htmlFor="store-bank" className="block text-xs font-medium text-[#171717] mb-1">
                Info Rekening Transfer
              </label>
              <input
                id="store-bank"
                type="text"
                value={storeDraft.bankAccountInfo}
                onChange={(e) => setStoreDraft({ ...storeDraft, bankAccountInfo: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.bankAccountInfo && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.bankAccountInfo}</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="store-free" className="block text-xs font-medium text-[#171717] mb-1">
                Minimal Gratis Ongkir (Rp)
              </label>
              <input
                id="store-free"
                type="number"
                min={0}
                value={storeDraft.freeShippingThreshold}
                onChange={(e) =>
                  setStoreDraft({ ...storeDraft, freeShippingThreshold: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.freeShippingThreshold && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.freeShippingThreshold}</p>
              )}
            </div>
            <div>
              <label htmlFor="store-ship" className="block text-xs font-medium text-[#171717] mb-1">
                Ongkos Kirim Standar (Rp)
              </label>
              <input
                id="store-ship"
                type="number"
                min={0}
                value={storeDraft.defaultShippingFee}
                onChange={(e) =>
                  setStoreDraft({ ...storeDraft, defaultShippingFee: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-[#E4E4E0] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
              {storeErrors.defaultShippingFee && (
                <p className="mt-1 text-xs text-[#991B1B]">{storeErrors.defaultShippingFee}</p>
              )}
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#171717] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={Boolean(storeDraft.active)}
              onChange={(e) => setStoreDraft({ ...storeDraft, active: e.target.checked })}
            />
            <span>Toko buka dan tampil di etalase publik</span>
          </label>
          <div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
