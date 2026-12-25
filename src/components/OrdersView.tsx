import { ChevronDown, ChevronUp, LogIn, PackageCheck, ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  cancelOrderByBuyer,
  fetchBuyerOrders,
  fetchOrderItems,
  OrderItemRecord,
  OrderRecord,
} from '../lib/storeService';
import { canBuyerCancelOrder, formatRupiah } from '../utils/validation';

interface OrdersViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onGoCatalog: () => void;
}

function formatDateId(ms: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function OrdersView({ user, authReady, onSignIn, onGoCatalog }: OrdersViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [itemsByOrder, setItemsByOrder] = useState<Record<string, OrderItemRecord[]>>({});
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!authReady || !user) {
      setOrders([]);
      return;
    }
    setLoading(true);
    setError('');
    fetchBuyerOrders(user.uid)
      .then((list) => {
        if (active) setOrders(list);
      })
      .catch((err) => {
        console.error(err);
        if (active) setError('Tidak dapat memuat daftar pesanan Anda saat ini.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const toggleExpand = async (orderId: string) => {
    if (expandedId === orderId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(orderId);
    if (!itemsByOrder[orderId]) {
      try {
        const items = await fetchOrderItems(orderId);
        setItemsByOrder((prev) => ({ ...prev, [orderId]: items }));
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await cancelOrderByBuyer(orderId);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: 'Dibatalkan' } : o))
      );
    } catch (err) {
      console.error(err);
      setError('Pesanan tidak dapat dibatalkan. Mungkin statusnya sudah diproses.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="max-w-[960px] mx-auto px-6 py-12">
      <div className="mb-8">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#171717]">
          Pesanan Saya
        </h1>
        <p className="mt-2 text-sm text-[#525252]">
          Pantau status pengiriman, nomor resi, dan riwayat pembelian Anda secara langsung.
        </p>
      </div>

      {!user ? (
        <div className="bg-white border border-[#E4E4E0] p-8 sm:p-10">
          <PackageCheck className="w-9 h-9 text-[#525252] stroke-[1.4] mb-4" aria-hidden="true" />
          <h2 className="font-serif text-xl font-semibold text-[#171717] mb-2">
            Masuk untuk melihat riwayat pesanan
          </h2>
          <p className="text-sm text-[#525252] max-w-md leading-relaxed mb-6">
            Demi privasi alamat dan nomor telepon penerima, detail pesanan hanya dapat diakses oleh akun pembeli yang bersangkutan.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Masuk dengan Google</span>
          </button>
        </div>
      ) : loading ? (
        <div className="bg-white border border-[#E4E4E0] p-8 text-sm text-[#525252]">
          Memuat riwayat pesanan...
        </div>
      ) : error ? (
        <div className="bg-[#FEF2F2] border border-[#FECACA] p-6 text-sm text-[#991B1B]" role="alert">
          {error}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-[#E4E4E0] p-8 sm:p-10">
          <p className="text-base font-medium text-[#171717] mb-2">Belum ada pesanan tercatat</p>
          <p className="text-sm text-[#525252] mb-6">
            Setelah Anda menyelesaikan checkout, nomor pesanan dan status pengiriman akan muncul di halaman ini.
          </p>
          <button
            type="button"
            onClick={onGoCatalog}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
          >
            <span>Jelajahi Katalog</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const expanded = expandedId === order.id;
            const items = itemsByOrder[order.id] || [];
            const canCancel = canBuyerCancelOrder(order.status);

            return (
              <article key={order.id} className="bg-white border border-[#E4E4E0]">
                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#525252]">
                      <span className="font-semibold text-[#171717] tabular-nums">{order.orderNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#1B4332]">{order.storeName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateId(order.createdAtMs)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{order.paymentMethod}</span>
                    </div>
                    <p className="text-sm font-medium text-[#171717]">
                      Status:{' '}
                      <span className={order.status === 'Dibatalkan' ? 'text-[#991B1B]' : 'text-[#1B4332]'}>
                        {order.status}
                      </span>
                      {order.trackingNumber && (
                        <span className="text-[#525252] font-normal"> · Resi {order.trackingNumber}</span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-left sm:text-right">
                      <span className="block text-xs text-[#525252]">{order.itemCount} barang</span>
                      <span className="block text-base font-semibold text-[#171717] tabular-nums">
                        {formatRupiah(order.total)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleExpand(order.id)}
                      aria-expanded={expanded}
                      aria-label={`${expanded ? 'Sembunyikan' : 'Lihat'} rincian pesanan ${order.orderNumber}`}
                      className="px-3 py-2 text-xs font-medium text-[#171717] border border-[#E4E4E0] hover:border-[#171717] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Rincian</span>
                      {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="px-6 pb-6 pt-4 border-t border-[#E4E4E0] bg-[#F8F8F6] space-y-4">
                    <div>
                      <p className="text-xs font-medium text-[#171717] mb-2">Alamat Pengiriman</p>
                      <p className="text-sm text-[#525252]">
                        {order.customerName} ({order.phone}) — {order.address}, {order.city} {order.postalCode}
                      </p>
                      {order.notes && (
                        <p className="text-xs text-[#525252] mt-1">Catatan: {order.notes}</p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-medium text-[#171717] mb-2">Daftar Barang</p>
                      {items.length === 0 ? (
                        <p className="text-xs text-[#525252]">Memuat item...</p>
                      ) : (
                        <ul className="divide-y divide-[#E4E4E0] bg-white border border-[#E4E4E0] px-4">
                          {items.map((item) => (
                            <li key={item.id} className="py-2.5 flex justify-between text-sm">
                              <div>
                                <span className="font-medium text-[#171717]">{item.productName}</span>
                                <span className="text-xs text-[#525252] block">
                                  {item.variant} · {item.quantity}× {formatRupiah(item.unitPrice)}
                                </span>
                              </div>
                              <span className="font-medium text-[#171717] tabular-nums">
                                {formatRupiah(item.lineTotal)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <p className="text-xs text-[#525252] tabular-nums">
                        Subtotal {formatRupiah(order.subtotal)} · Ongkir{' '}
                        {order.shippingFee === 0 ? 'Gratis' : formatRupiah(order.shippingFee)}
                      </p>
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => handleCancel(order.id)}
                          disabled={cancellingId === order.id}
                          className="px-3.5 py-2 text-xs font-medium text-[#991B1B] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                        >
                          {cancellingId === order.id ? 'Membatalkan...' : 'Batalkan Pesanan'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
