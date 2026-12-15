import React from 'react';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface PlayerAvatarBadgeProps {
  username: string;
  avatarColor?: string;
  avatarIcon?: string;
  size?: AvatarSize;
  ring?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-sm',
  md: 'w-11 h-11 text-base',
  lg: 'w-16 h-16 text-2xl',
  xl: 'w-24 h-24 text-4xl',
};

export const PlayerAvatarBadge: React.FC<PlayerAvatarBadgeProps> = ({
  username,
  avatarColor = '#10b981',
  avatarIcon = '',
  size = 'md',
  ring = true,
  className = '',
}) => {
  const initial = (username.trim()[0] || '?').toUpperCase();

  return (
    <div className={`${ring ? 'avatar-ring' : ''} rounded-full shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-bold text-white select-none border-2 border-ink-950`}
        style={{
          background: `radial-gradient(circle at 32% 28%, color-mix(in srgb, ${avatarColor} 55%, white) 0%, ${avatarColor} 45%, color-mix(in srgb, ${avatarColor} 55%, black) 100%)`,
        }}
      >
        {avatarIcon ? (
          <span className="leading-none drop-shadow">{avatarIcon}</span>
        ) : (
          <span className="font-display drop-shadow">{initial}</span>
        )}
      </div>
    </div>
  );
};
