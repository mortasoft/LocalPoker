import React from 'react';

interface ChipIconProps {
  size?: number;
  color?: string;
  className?: string;
}

export const ChipIcon: React.FC<ChipIconProps> = ({ size = 16, color = '#d9ad45', className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    <circle cx="12" cy="12" r="11" fill={color} />
    <circle cx="12" cy="12" r="11" fill="url(#chip-shade)" />
    <g stroke="#fffaf0" strokeWidth="2.6" strokeLinecap="butt">
      <path d="M12 1 V5" />
      <path d="M12 19 V23" />
      <path d="M1 12 H5" />
      <path d="M19 12 H23" />
      <path d="M4.2 4.2 L7 7" />
      <path d="M17 17 L19.8 19.8" />
      <path d="M4.2 19.8 L7 17" />
      <path d="M17 7 L19.8 4.2" />
    </g>
    <circle cx="12" cy="12" r="6.2" fill={color} stroke="#fffaf0" strokeOpacity="0.85" strokeWidth="1" strokeDasharray="2 1.5" />
    <defs>
      <radialGradient id="chip-shade" cx="0.35" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
        <stop offset="1" stopColor="#000" stopOpacity="0.25" />
      </radialGradient>
    </defs>
  </svg>
);

export const ChipAmount: React.FC<{
  value: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ value, size = 'md', className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 font-bold tabular text-gold-200 ${
      size === 'lg' ? 'text-xl' : size === 'md' ? 'text-sm' : 'text-xs'
    } ${className}`}
  >
    <ChipIcon size={size === 'lg' ? 22 : size === 'md' ? 16 : 13} />
    {value}
  </span>
);
