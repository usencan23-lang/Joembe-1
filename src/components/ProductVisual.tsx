import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';

interface ProductVisualProps {
  src: string;
  alt: string;
  category: string;
  className?: string;
}

function TeakTrayIllustration({ title }: { title: string }) {
  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F2F1ED] via-[#ECEBE6] to-[#E5E3DC] p-6 select-none"
      role="img"
      aria-label={title}
    >
      <div className="w-full h-full border border-[#D8D5CC] flex flex-col items-center justify-between py-5 px-6">
        <span className="text-[11px] tracking-[0.08em] text-[#66635B] font-medium">
          Seri Kayu · Edisi Terbatas
        </span>

        <svg
          viewBox="0 0 320 150"
          className="w-[82%] max-w-[260px] h-auto"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Architectural top-down schematic of solid teak tray */}
          <rect x="24" y="22" width="272" height="106" rx="10" stroke="#5D4632" strokeWidth="1.4" fill="#E9E5DC" />
          <rect x="40" y="34" width="240" height="82" rx="5" stroke="#8C735B" strokeWidth="1" fill="#F4F1EA" />
          {/* Subtle wood grain contours */}
          <path d="M52 54C108 49 182 59 268 53" stroke="#C7B9A6" strokeWidth="1" />
          <path d="M52 75C122 71 198 79 268 74" stroke="#C7B9A6" strokeWidth="1" />
          <path d="M52 96C116 92 204 100 268 95" stroke="#C7B9A6" strokeWidth="1" />
          {/* Side handle cutouts */}
          <rect x="30" y="61" width="4" height="28" rx="2" fill="#5D4632" opacity="0.7" />
          <rect x="286" y="61" width="4" height="28" rx="2" fill="#5D4632" opacity="0.7" />
          {/* Dimension tick lines */}
          <line x1="24" y1="140" x2="296" y2="140" stroke="#8C897F" strokeWidth="0.8" />
          <line x1="24" y1="136" x2="24" y2="144" stroke="#8C897F" strokeWidth="0.8" />
          <line x1="296" y1="136" x2="296" y2="144" stroke="#8C897F" strokeWidth="0.8" />
        </svg>

        <span className="text-[11px] text-[#66635B] tabular-nums">
          42 × 26 cm · Jati Perhutani Jepara
        </span>
      </div>
    </div>
  );
}

export function ProductVisual({ src, alt, category, className = '' }: ProductVisualProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    if (category === 'Kayu & Rumah' || alt.toLowerCase().includes('nampan') || alt.toLowerCase().includes('kayu')) {
      return <TeakTrayIllustration title={alt} />;
    }
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-[#EFEFEC] text-[#525252] p-6 text-center ${className}`}
      >
        <Package className="w-8 h-8 mb-2 stroke-[1.5] text-[#525252]" aria-hidden="true" />
        <span className="text-xs font-medium leading-snug max-w-[180px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
