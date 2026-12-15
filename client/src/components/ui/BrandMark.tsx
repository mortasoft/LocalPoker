import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
}

const CREST_SIZE = { sm: 36, md: 44, lg: 76 } as const;

export const BrandCrest: React.FC<{ size?: number }> = ({ size = 44 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0 drop-shadow-[0_6px_14px_rgba(217,173,69,0.35)]">
    <defs>
      <linearGradient id="crest-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff3c9" />
        <stop offset="0.45" stopColor="#e9c76a" />
        <stop offset="1" stopColor="#9c711f" />
      </linearGradient>
      <radialGradient id="crest-fill" cx="0.5" cy="0.35" r="0.75">
        <stop offset="0" stopColor="#1f1b27" />
        <stop offset="1" stopColor="#09080c" />
      </radialGradient>
    </defs>
    <path
      d="M32 2 L58 12 V32 C58 47 46 57 32 62 C18 57 6 47 6 32 V12 Z"
      fill="url(#crest-fill)"
      stroke="url(#crest-gold)"
      strokeWidth="2.5"
    />
    <path
      d="M32 7 L53 15 V32 C53 44 44 52 32 57 C20 52 11 44 11 32 V15 Z"
      fill="none"
      stroke="url(#crest-gold)"
      strokeOpacity="0.35"
      strokeWidth="1"
    />
    <path
      d="M19 24 L24 30 L32 19 L40 30 L45 24 L43 36 H21 Z"
      fill="url(#crest-gold)"
    />
    <rect x="21" y="38" width="22" height="3" rx="1.5" fill="url(#crest-gold)" />
    <text
      x="32"
      y="53"
      textAnchor="middle"
      fontFamily="Georgia, serif"
      fontSize="11"
      fill="url(#crest-gold)"
    >
      ♠
    </text>
  </svg>
);

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  showWordmark = true,
  subtitle = "Club Privado · Texas Hold'em",
}) => (
  <div className="flex items-center gap-3 min-w-0">
    <BrandCrest size={CREST_SIZE[size]} />
    {showWordmark && (
      <div className="min-w-0 leading-tight">
        <div
          className={`font-display font-bold tracking-[0.08em] gold-text truncate ${size === 'lg' ? 'text-3xl sm:text-4xl' : size === 'md' ? 'text-lg' : 'text-base'
            }`}
        >
          MortaPoker <span className="text-[0.62em] tracking-[0.3em] align-middle">VIP</span>
        </div>
        {subtitle && (
          <div
            className={`uppercase tracking-[0.22em] text-gold-200/60 font-semibold truncate ${size === 'lg' ? 'text-[11px] sm:text-xs mt-1' : 'text-[9px]'
              }`}
          >
            {subtitle}
          </div>
        )}
      </div>
    )}
  </div>
);
