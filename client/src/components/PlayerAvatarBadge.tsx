import React from 'react';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

interface PlayerAvatarBadgeProps {
  username: string;
  avatarColor?: string;
  avatarIcon?: string;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-6 h-6 rounded-lg text-[11px]',
  sm: 'w-8 h-8 rounded-xl text-sm',
  md: 'w-10 h-10 rounded-xl text-base',
  lg: 'w-14 h-14 rounded-2xl text-2xl',
};

export const PlayerAvatarBadge: React.FC<PlayerAvatarBadgeProps> = ({
  username,
  avatarColor = '#10b981',
  avatarIcon = '',
  size = 'md',
  className = '',
}) => {
  const initial = (username.trim()[0] || '?').toUpperCase();

  return (
    <div
      className={`${SIZE_CLASSES[size]} border border-white/20 flex items-center justify-center font-bold text-white shrink-0 select-none shadow-inner ${className}`}
      style={{ backgroundColor: avatarColor }}
    >
      {avatarIcon ? (
        <span className="leading-none">{avatarIcon}</span>
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
};
