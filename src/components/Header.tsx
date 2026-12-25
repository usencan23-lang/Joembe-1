import { ShoppingBag, Menu, X } from 'lucide-react';
import { useState } from 'react';

export type AppView = 'catalog' | 'orders' | 'admin' | 'checkout';

interface HeaderProps {
  storeName: string;
  activeView: AppView;
  cartCount: number;
  onNavigate: (view: AppView, scrollTo?: string) => void;
  onOpenCart: () => void;
}

export function Header({ storeName, activeView, cartCount, onNavigate, onOpenCart }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLink = (view: AppView, scrollTo?: string) => {
    setMobileMenuOpen(false);
    onNavigate(view, scrollTo);
  };

  return (
    <header className="sticky top-0 z-30 bg-[#F8F8F6]/95 backdrop-blur-sm border-b border-[#E4E4E0]">
      <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => handleLink('catalog', 'top')}
          aria-label={storeName}
          className="font-serif text-xl font-semibold tracking-tight text-[#171717] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] rounded-sm"
        >
          {Array.from(storeName).map((char, idx) => (
            <span
              key={`${char}-${idx}`}
              aria-hidden="true"
              className="brand-wave-char"
            >
              {char === ' ' ? '\u00A0' : char}
            </span>
          ))}
        </button>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav aria-label="Navigasi Utama" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525252]">
          <button
            type="button"
            onClick={() => handleLink('catalog', 'katalog')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#171717] ${
              activeView === 'catalog' ? 'text-[#171717] underline underline-offset-8 decoration-[#1B4332]' : ''
            }`}
          >
            Katalog
          </button>
          <button
            type="button"
            onClick={() => handleLink('catalog', 'cerita')}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#171717]"
          >
            Cerita
          </button>
          <button
            type="button"
            onClick={() => handleLink('orders')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#171717] ${
              activeView === 'orders' ? 'text-[#171717] underline underline-offset-8 decoration-[#1B4332]' : ''
            }`}
          >
            Pesanan
          </button>
          <button
            type="button"
            onClick={() => handleLink('admin')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#171717] ${
              activeView === 'admin' ? 'text-[#171717] underline underline-offset-8 decoration-[#1B4332]' : ''
            }`}
          >
            Kelola Toko
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Buka keranjang belanja, ${cartCount} barang`}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1B4332]"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">Keranjang ({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 text-[#171717] hover:bg-[#EFEFEC] transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileMenuOpen && (
        <nav
          aria-label="Navigasi Mobile"
          className="md:hidden bg-[#F8F8F6] border-t border-[#E4E4E0] px-6 py-4 flex flex-col gap-1"
        >
          <button
            type="button"
            onClick={() => handleLink('catalog', 'katalog')}
            className="text-left py-2.5 text-sm font-medium text-[#171717] cursor-pointer"
          >
            Katalog
          </button>
          <button
            type="button"
            onClick={() => handleLink('catalog', 'cerita')}
            className="text-left py-2.5 text-sm font-medium text-[#171717] cursor-pointer"
          >
            Cerita
          </button>
          <button
            type="button"
            onClick={() => handleLink('orders')}
            className="text-left py-2.5 text-sm font-medium text-[#171717] cursor-pointer"
          >
            Pesanan
          </button>
          <button
            type="button"
            onClick={() => handleLink('admin')}
            className="text-left py-2.5 text-sm font-medium text-[#171717] cursor-pointer"
          >
            Kelola Toko
          </button>
        </nav>
      )}
    </header>
  );
}
