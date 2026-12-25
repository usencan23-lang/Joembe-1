import { ArrowLeft, CheckCircle2, LogIn, Store } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { ShopConfigData } from '../data/seedCatalog';
import {
  CreatedOrderSummary,
  createOrdersPerStoreInFirestore,
  fetchSavedCustomerProfile,
} from '../lib/storeService';
import { groupCartItemsByStore, StoreRecord } from '../utils/stores';
import {
  CartItem,
  CheckoutFormInput,
  CheckoutValidationErrors,
  formatRupiah,
  PAYMENT_METHODS,
  validateCheckoutForm,
} from '../utils/validation';
import { ProductVisual } from './ProductVisual';

interface CheckoutViewProps {
  user: User | null;
  cart: CartItem[];
  storesById: Record<string, StoreRecord>;
  shopConfig: ShopConfigData;
  onBack: () => void;
  onSignIn: () => Promise<void>;
  onOrderSuccess: (orderLabel: string) => void;
  onViewOrders: () => void;
}

export function CheckoutView({
  user,
  cart,
  storesById,
  shopConfig,
  onBack,
  onSignIn,
  onOrderSuccess,
  onViewOrders,
}: CheckoutViewProps) {
  const [form, setForm] = useState<CheckoutFormInput>({
    customerName: user?.displayName || '',
    phone: '',
    address: '',
    city: '',
    postalCode: '',
    paymentMethod: 'COD',
    notes: '',
  });
  const [errors, setErrors] = useState<CheckoutValidationErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedOrders, setConfirmedOrders] = useState<{
    orders: CreatedOrderSummary[];
    grandTotal: number;
    paymentMethod: 'COD' | 'Transfer Bank';
    customerName: string;
    city: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!user) return;
    setForm((prev) => ({
      ...prev,
      customerName: prev.customerName || user.displayName || '',
    }));
    fetchSavedCustomerProfile(user.uid).then((profile) => {
      if (!active || !profile) return;
      setForm((prev) => ({
        ...prev,
        customerName: prev.customerName || profile.fullName,
        phone: prev.phone || profile.phone,
        address: prev.address || profile.address,
        city: prev.city || profile.city,
        postalCode: prev.postalCode || profile.postalCode,
      }));
    });
    return () => {
      active = false;
    };
  }, [user]);

  const grouped = groupCartItemsByStore(cart, storesById, shopConfig);

  const updateField = <K extends keyof CheckoutFormInput>(
    field: K,
    value: CheckoutFormInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    setSubmitError('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError('');

    const validationErrors = validateCheckoutForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    if (!user) {
      setSubmitError('Silakan masuk dengan akun Google terlebih dahulu untuk menyimpan pesanan Anda dengan aman.');
      return;
    }

    if (cart.length === 0 || grouped.groups.length === 0) {
      setSubmitError('Keranjang Anda masih kosong.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createOrdersPerStoreInFirestore({
        buyerId: user.uid,
        buyerEmail: user.email || '',
        form,
        storeGroups: grouped.groups,
      });
      setConfirmedOrders({
        orders: created,
        grandTotal: grouped.total,
        paymentMethod: form.paymentMethod,
        customerName: form.customerName.trim(),
        city: form.city.trim(),
      });
      onOrderSuccess(
        created.length === 1
          ? created[0].orderNumber
          : `${created.length} pesanan toko`
      );
    } catch (err) {
      console.error(err);
      setSubmitError('Gagal menyimpan pesanan ke server. Periksa koneksi Anda lalu coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrders) {
    return (
      <section className="max-w-[780px] mx-auto px-6 py-16">
        <div className="bg-white border border-[#E4E4E0] p-8 sm:p-10 space-y-6">
          <div>
            <CheckCircle2 className="w-10 h-10 text-[#1B4332] stroke-[1.5] mb-4" aria-hidden="true" />
            <h1 className="font-serif text-3xl font-semibold text-[#171717]">
              Pesanan Diterima
            </h1>
            <p className="mt-2 text-sm text-[#525252] leading-relaxed">
              Terima kasih, <span className="font-medium text-[#171717]">{confirmedOrders.customerName}</span>.{' '}
              {confirmedOrders.orders.length > 1
                ? `${confirmedOrders.orders.length} pesanan telah diteruskan langsung ke masing-masing akun toko.`
                : 'Pesanan Anda sedang menunggu konfirmasi dari penjual.'}
            </p>
          </div>

          <div className="space-y-3 border-t border-[#E4E4E0] pt-5">
            {confirmedOrders.orders.map((ord) => (
              <div key={ord.orderId} className="p-4 bg-[#F8F8F6] border border-[#E4E4E0] space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#171717]">
                    <Store className="w-3.5 h-3.5 text-[#1B4332]" aria-hidden="true" />
                    <span>{ord.storeName}</span>
                  </span>
                  <span className="text-xs font-semibold text-[#171717] tabular-nums">{ord.orderNumber}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525252]">
                  <span>
                    {confirmedOrders.paymentMethod} · Menunggu Konfirmasi ({confirmedOrders.city})
                  </span>
                  <span className="font-semibold text-[#171717] tabular-nums">
                    {formatRupiah(ord.total)}
                  </span>
                </div>
                {confirmedOrders.paymentMethod === 'Transfer Bank' && (
                  <p className="text-xs text-[#525252] pt-2 border-t border-[#E4E4E0]">
                    Transfer ke <span className="font-medium text-[#171717]">{ord.bankAccountInfo}</span> · WA {ord.whatsappNumber}
                  </p>
                )}
              </div>
            ))}
          </div>

          {confirmedOrders.orders.length > 1 && (
            <div className="flex justify-between items-center text-sm font-semibold text-[#171717] pt-2 border-t border-[#E4E4E0]">
              <span>Total Keseluruhan</span>
              <span className="tabular-nums">{formatRupiah(confirmedOrders.grandTotal)}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={onViewOrders}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
            >
              Pantau Pesanan Saya
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 text-sm font-medium text-[#171717] border border-[#E4E4E0] hover:border-[#171717] transition-colors cursor-pointer"
            >
              Kembali Belanja
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-10 sm:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#525252] hover:text-[#171717] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Kembali ke Katalog</span>
      </button>

      <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#171717] mb-8">
        Checkout & Pengiriman
      </h1>

      {cart.length === 0 ? (
        <div className="bg-white border border-[#E4E4E0] p-10 text-center">
          <p className="text-base font-medium text-[#171717] mb-2">Keranjang belanja kosong</p>
          <p className="text-sm text-[#525252] mb-6">
            Tambahkan produk terlebih dahulu sebelum mengisi data pengiriman.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
          >
            Pilih Produk
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Shipping & payment form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-7 bg-white border border-[#E4E4E0] p-6 sm:p-8 space-y-6"
          >
            {!user && (
              <div className="p-4 bg-[#F8F8F6] border border-[#E4E4E0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#171717]">Masuk untuk menyimpan pesanan</p>
                  <p className="text-xs text-[#525252] mt-0.5">
                    Data pengiriman Anda dilindungi secara pribadi dan diteruskan ke akun toko tujuan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Masuk Google</span>
                </button>
              </div>
            )}

            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-[#171717]">Data Penerima</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="checkout-name" className="block text-xs font-medium text-[#171717] mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    value={form.customerName}
                    onChange={(e) => updateField('customerName', e.target.value)}
                    placeholder="Contoh: Nadia Pratama"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332]"
                  />
                  {errors.customerName && (
                    <p className="mt-1 text-xs text-[#991B1B]" role="alert">{errors.customerName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-phone" className="block text-xs font-medium text-[#171717] mb-1.5">
                    Nomor HP / WhatsApp
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="081234567890"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332]"
                  />
                  {errors.phone && (
                    <p className="mt-1 text-xs text-[#991B1B]" role="alert">{errors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="checkout-address" className="block text-xs font-medium text-[#171717] mb-1.5">
                  Alamat Lengkap
                </label>
                <textarea
                  id="checkout-address"
                  rows={3}
                  value={form.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan, kecamatan"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332] resize-none"
                />
                {errors.address && (
                  <p className="mt-1 text-xs text-[#991B1B]" role="alert">{errors.address}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="checkout-city" className="block text-xs font-medium text-[#171717] mb-1.5">
                    Kota / Kabupaten
                  </label>
                  <input
                    id="checkout-city"
                    type="text"
                    value={form.city}
                    onChange={(e) => updateField('city', e.target.value)}
                    placeholder="Contoh: Kutai Timur"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332]"
                  />
                  {errors.city && (
                    <p className="mt-1 text-xs text-[#991B1B]" role="alert">{errors.city}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-postal" className="block text-xs font-medium text-[#171717] mb-1.5">
                    Kode Pos
                  </label>
                  <input
                    id="checkout-postal"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    value={form.postalCode}
                    onChange={(e) => updateField('postalCode', e.target.value.replace(/\D/g, '').slice(0, 5))}
                    placeholder="75656"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332] tabular-nums"
                  />
                  {errors.postalCode && (
                    <p className="mt-1 text-xs text-[#991B1B]" role="alert">{errors.postalCode}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-5 border-t border-[#E4E4E0] space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#171717]">Metode Pembayaran</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PAYMENT_METHODS.map((method) => {
                  const active = form.paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => updateField('paymentMethod', method)}
                      className={`p-4 text-left border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1B4332] bg-[#1B4332]/5'
                          : 'border-[#E4E4E0] hover:border-[#171717]'
                      }`}
                    >
                      <span className="block text-sm font-medium text-[#171717]">
                        {method === 'COD' ? 'COD (Bayar di Tempat)' : 'Transfer Bank Manual'}
                      </span>
                      <span className="block text-xs text-[#525252] mt-1">
                        {method === 'COD'
                          ? 'Bayar tunai saat kurir tiba di alamat tujuan.'
                          : 'Transfer ke rekening masing-masing toko setelah checkout.'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-[#E4E4E0]">
              <label htmlFor="checkout-notes" className="block text-xs font-medium text-[#171717] mb-1.5">
                Catatan Pengiriman (Opsional)
              </label>
              <input
                id="checkout-notes"
                type="text"
                value={form.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder="Contoh: Packing kado atau instruksi lokasi rumah"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332]"
              />
              {errors.notes && (
                <p className="mt-1 text-xs text-[#991B1B]" role="alert">{errors.notes}</p>
              )}
            </div>

            {submitError && (
              <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3" role="alert">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-6 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-60 transition-colors cursor-pointer tabular-nums"
            >
              {submitting
                ? 'Memproses Pesanan...'
                : grouped.groups.length > 1
                ? `Buat ${grouped.groups.length} Pesanan Toko · ${formatRupiah(grouped.total)}`
                : `Buat Pesanan · ${formatRupiah(grouped.total)}`}
            </button>
          </form>

          {/* Right: Per-Store Order Summary */}
          <aside className="lg:col-span-5 bg-white border border-[#E4E4E0] p-6 sm:p-8 lg:sticky lg:top-24 space-y-5">
            <h2 className="font-serif text-xl font-semibold text-[#171717]">
              Ringkasan Pesanan ({grouped.itemCount} unit)
            </h2>

            <div className="space-y-5">
              {grouped.groups.map((group) => (
                <div key={group.storeId} className="space-y-2.5 pb-4 border-b border-[#E4E4E0] last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#171717]">
                      <Store className="w-3.5 h-3.5 text-[#1B4332]" aria-hidden="true" />
                      <span>{group.storeName}</span>
                    </span>
                    <span className="text-[#525252] tabular-nums">
                      Ongkir {group.shippingFee === 0 ? 'Gratis' : formatRupiah(group.shippingFee)}
                    </span>
                  </div>
                  <ul className="divide-y divide-[#EFEFEC]">
                    {group.items.map((item) => (
                      <li key={`${item.productId}-${item.variant}`} className="py-2.5 flex gap-3 items-center">
                        <div className="w-12 h-12 bg-[#EFEFEC] shrink-0 overflow-hidden">
                          <ProductVisual src={item.imageUrl} alt={item.productName} category={item.category} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[#171717] truncate">{item.productName}</p>
                          <p className="text-xs text-[#525252]">
                            {item.variant} · {item.quantity}×
                          </p>
                        </div>
                        <span className="text-sm font-medium text-[#171717] tabular-nums shrink-0">
                          {formatRupiah(item.unitPrice * item.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {form.paymentMethod === 'Transfer Bank' && (
                    <p className="text-[11px] text-[#525252]">
                      Rekening: <span className="font-medium text-[#171717]">{group.bankAccountInfo}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>

            <dl className="space-y-2 text-sm border-t border-[#E4E4E0] pt-4">
              <div className="flex justify-between text-[#525252]">
                <dt>Subtotal Barang</dt>
                <dd className="tabular-nums text-[#171717]">{formatRupiah(grouped.subtotal)}</dd>
              </div>
              <div className="flex justify-between text-[#525252]">
                <dt>Total Ongkos Kirim</dt>
                <dd className="tabular-nums text-[#171717]">
                  {grouped.shippingFee === 0 ? 'Gratis' : formatRupiah(grouped.shippingFee)}
                </dd>
              </div>
              <div className="flex justify-between pt-3 border-t border-[#E4E4E0] text-base font-semibold text-[#171717]">
                <dt>Total Pembayaran</dt>
                <dd className="tabular-nums">{formatRupiah(grouped.total)}</dd>
              </div>
            </dl>
          </aside>
        </div>
      )}
    </section>
  );
}
