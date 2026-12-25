import { Minus, Plus, ShoppingBag, Store, Trash2, X, ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { ShopConfigData } from '../data/seedCatalog';
import { groupCartItemsByStore, StoreRecord } from '../utils/stores';
import { CartItem, formatRupiah } from '../utils/validation';
import { ProductVisual } from './ProductVisual';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  storesById: Record<string, StoreRecord>;
  shopConfig: ShopConfigData;
  onClose: () => void;
  onUpdateQty: (productId: string, variant: string, delta: number) => void;
  onRemoveItem: (productId: string, variant: string) => void;
  onProceedCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  storesById,
  shopConfig,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onProceedCheckout,
}: CartDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const grouped = groupCartItemsByStore(items, storesById, shopConfig);
  const multiStore = grouped.groups.length > 1;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-white border-l border-[#E4E4E0] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E4E4E0] flex items-center justify-between">
          <h2 id="cart-drawer-title" className="font-serif text-xl font-semibold text-[#171717]">
            Keranjang ({grouped.itemCount})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup keranjang belanja"
            className="w-9 h-9 flex items-center justify-center text-[#525252] hover:text-[#171717] hover:bg-[#EFEFEC] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Multi-store info bar */}
        {multiStore && (
          <div className="px-6 py-2.5 bg-[#F8F8F6] border-b border-[#E4E4E0] text-xs text-[#525252]">
            Berisi produk dari <span className="font-semibold text-[#171717]">{grouped.groups.length} toko</span>. Pesanan otomatis dipisahkan per toko saat checkout.
          </div>
        )}

        {/* Items list grouped by store */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-[#A3A3A3] stroke-[1.3] mb-3" aria-hidden="true" />
              <p className="font-medium text-sm text-[#171717] mb-1">Keranjang Anda masih kosong</p>
              <p className="text-xs text-[#525252] max-w-[240px] leading-relaxed mb-6">
                Pilih produk kebutuhan harian dan pilihan lokal dari berbagai akun toko di JOEMBE.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
              >
                Lihat Katalog
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.groups.map((group) => (
                <div key={group.storeId} className="space-y-3">
                  <div className="pb-2 border-b border-[#E4E4E0]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171717]">
                        <Store className="w-3.5 h-3.5 text-[#1B4332] shrink-0" aria-hidden="true" />
                        <span className="truncate">{group.storeName}</span>
                      </span>
                      <span className="text-xs text-[#525252] tabular-nums shrink-0">
                        {group.shippingFee === 0 ? 'Gratis ongkir' : `Ongkir ${formatRupiah(group.shippingFee)}`}
                      </span>
                    </div>
                    {!group.qualifiesFreeShipping && group.freeShippingThreshold > 0 && (
                      <div className="mt-1.5 space-y-1">
                        <p className="text-[11px] text-[#525252]">
                          Tambah <span className="font-medium text-[#171717] tabular-nums">{formatRupiah(group.remainingForFreeShipping)}</span> di toko ini untuk gratis ongkir.
                        </p>
                        <div className="w-full h-1 bg-[#E4E4E0] overflow-hidden">
                          <div
                            className="h-full bg-[#1B4332] transition-all duration-200"
                            style={{ width: `${group.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <ul className="divide-y divide-[#EFEFEC]">
                    {group.items.map((item) => (
                      <li key={`${item.productId}-${item.variant}`} className="py-3 first:pt-0 flex gap-3.5">
                        <div className="w-18 h-18 bg-[#EFEFEC] shrink-0 overflow-hidden">
                          <ProductVisual
                            src={item.imageUrl}
                            alt={item.productName}
                            category={item.category}
                          />
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-medium text-[#171717] leading-snug truncate">
                                {item.productName}
                              </h3>
                              <button
                                type="button"
                                onClick={() => onRemoveItem(item.productId, item.variant)}
                                aria-label={`Hapus ${item.productName} varian ${item.variant}`}
                                className="text-[#737373] hover:text-[#991B1B] p-1 -mr-1 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-xs text-[#525252] mt-0.5">{item.variant}</p>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between">
                            <div className="flex items-center border border-[#E4E4E0]">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.productId, item.variant, -1)}
                                aria-label={`Kurangi jumlah ${item.productName}`}
                                className="w-7 h-7 flex items-center justify-center text-[#171717] hover:bg-[#EFEFEC] cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center text-xs font-medium tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.productId, item.variant, 1)}
                                disabled={item.quantity >= item.maxStock}
                                aria-label={`Tambah jumlah ${item.productName}`}
                                className="w-7 h-7 flex items-center justify-center text-[#171717] hover:bg-[#EFEFEC] disabled:opacity-40 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="text-sm font-medium text-[#171717] tabular-nums">
                              {formatRupiah(item.unitPrice * item.quantity)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer totals */}
        {items.length > 0 && (
          <div className="px-6 py-5 border-t border-[#E4E4E0] bg-[#F8F8F6] space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#525252]">
                <span>Subtotal Barang</span>
                <span className="tabular-nums text-[#171717]">{formatRupiah(grouped.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#525252]">
                <span>Total Ongkos Kirim</span>
                <span className="tabular-nums text-[#171717]">
                  {grouped.shippingFee === 0 ? 'Gratis' : formatRupiah(grouped.shippingFee)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E4E4E0] font-semibold text-[#171717]">
                <span>Total Estimasi</span>
                <span className="tabular-nums">{formatRupiah(grouped.total)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onProceedCheckout}
              className="w-full py-3 px-5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Lanjut ke Pembayaran</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
