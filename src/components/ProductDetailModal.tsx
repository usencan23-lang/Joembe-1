import { Minus, Plus, X, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatRupiah, Product } from '../utils/validation';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  storeName?: string;
  onClose: () => void;
  onAddToCart: (product: Product, variant: string, quantity: number) => void;
  onOpenStore?: (storeId: string) => void;
}

export function ProductDetailModal({
  product,
  storeName,
  onClose,
  onAddToCart,
  onOpenStore,
}: ProductDetailModalProps) {
  const [selectedVariant, setSelectedVariant] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    if (product) {
      setSelectedVariant(product.variants[0] || 'Standar');
      setQuantity(1);
      setAddedFeedback(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const isOutOfStock = product.stock <= 0;

  const handleAdd = () => {
    if (isOutOfStock) return;
    onAddToCart(product, selectedVariant || product.variants[0] || 'Standar', quantity);
    setAddedFeedback(true);
    window.setTimeout(() => {
      setAddedFeedback(false);
      onClose();
    }, 350);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-white border border-[#E4E4E0] max-h-[92vh] overflow-y-auto grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup detail produk"
          className="absolute top-3 right-3 z-10 w-10 h-10 bg-white/90 hover:bg-white border border-[#E4E4E0] flex items-center justify-center text-[#171717] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left: Image stage */}
        <div className="bg-[#EFEFEC] aspect-[4/3] md:aspect-auto md:min-h-[440px]">
          <ProductVisual
            src={product.imageUrl}
            alt={product.name}
            category={product.category}
          />
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#525252] mb-2">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{product.material}</span>
            </div>

            <h2 id="pdp-title" className="font-serif text-2xl sm:text-3xl font-semibold text-[#171717] leading-tight">
              {product.name}
            </h2>

            {storeName && (
              <p className="mt-2 text-xs text-[#525252]">
                Dijual oleh{' '}
                {onOpenStore ? (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenStore(product.storeId || 'joembe-utama');
                      onClose();
                    }}
                    className="font-medium text-[#1B4332] hover:underline cursor-pointer"
                  >
                    {storeName}
                  </button>
                ) : (
                  <span className="font-medium text-[#171717]">{storeName}</span>
                )}
              </p>
            )}

            <p className="mt-3 text-xl font-semibold text-[#171717] tabular-nums">
              {formatRupiah(product.price)}
            </p>

            <p className="mt-4 text-sm text-[#525252] leading-relaxed">
              {product.description}
            </p>

            {/* Variant selector */}
            <div className="mt-6 pt-5 border-t border-[#E4E4E0]">
              <div className="text-xs font-medium text-[#171717] mb-2.5">
                Pilih Varian: <span className="text-[#525252] font-normal">{selectedVariant}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const active = selectedVariant === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setSelectedVariant(variant)}
                      className={`px-3.5 py-2 text-xs font-medium border transition-colors duration-100 cursor-pointer ${
                        active
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-white text-[#171717] border-[#E4E4E0] hover:border-[#171717]'
                      }`}
                    >
                      {variant}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantity & stock */}
            <div className="mt-5 flex items-center justify-between">
              <div className="flex items-center border border-[#E4E4E0]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={isOutOfStock || quantity <= 1}
                  aria-label="Kurangi jumlah"
                  className="w-10 h-10 flex items-center justify-center text-[#171717] hover:bg-[#EFEFEC] disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-medium tabular-nums">
                  {isOutOfStock ? 0 : quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                  disabled={isOutOfStock || quantity >= product.stock}
                  aria-label="Tambah jumlah"
                  className="w-10 h-10 flex items-center justify-center text-[#171717] hover:bg-[#EFEFEC] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-xs text-[#525252] tabular-nums">
                {isOutOfStock ? 'Stok habis' : `Tersedia ${product.stock} unit`}
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E4E4E0] flex flex-col gap-2">
            <button
              type="button"
              onClick={handleAdd}
              disabled={isOutOfStock}
              className="w-full py-3 px-5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:bg-[#A3A3A3] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isOutOfStock ? (
                'Stok Habis'
              ) : addedFeedback ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Ditambahkan ke Keranjang</span>
                </>
              ) : (
                <span>Tambah ke Keranjang · {formatRupiah(product.price * quantity)}</span>
              )}
            </button>
            <p className="text-xs text-[#525252] text-center">
              Mendukung COD & Transfer Bank · Pengiriman ke seluruh Indonesia
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
