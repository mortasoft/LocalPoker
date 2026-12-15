import React, { useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import { TableReaction } from '../types';
import { soundFX } from '../utils/sound';

interface FloatingReactionItem extends TableReaction {
  leftPct: number;
  driftPx: number;
  durationMs: number;
}

interface FloatingReactionsProps {
  socket: Socket | null;
}

export const FloatingReactions: React.FC<FloatingReactionsProps> = ({ socket }) => {
  const [reactions, setReactions] = useState<FloatingReactionItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    if (!socket) return;

    const handleReaction = (payload: TableReaction) => {
      if (!payload?.id || !payload.emoji) return;
      const durationMs = 2200 + Math.random() * 500;
      const item: FloatingReactionItem = {
        ...payload,
        leftPct: 12 + Math.random() * 68,
        driftPx: (Math.random() - 0.5) * 96,
        durationMs,
      };

      setReactions((prev) => [...prev.slice(-11), item]);
      soundFX.playReaction();

      const timer = setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== item.id));
        timersRef.current.delete(item.id);
      }, durationMs + 120);
      timersRef.current.set(item.id, timer);
    };

    socket.on('table_reaction', handleReaction);
    const timers = timersRef.current;
    return () => {
      socket.off('table_reaction', handleReaction);
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, [socket]);

  if (reactions.length === 0) return null;

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-20" aria-hidden="true">
      {reactions.map((item) => (
        <div
          key={item.id}
          className="reaction-float absolute bottom-6 flex flex-col items-center gap-1"
          style={
            {
              left: `${item.leftPct}%`,
              animationDuration: `${item.durationMs}ms`,
              '--reaction-drift': `${item.driftPx}px`,
            } as React.CSSProperties
          }
        >
          <span className="text-4xl sm:text-5xl leading-none drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)] select-none">
            {item.emoji}
          </span>
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-gold-300/40 text-white whitespace-nowrap max-w-[96px] overflow-hidden text-ellipsis shadow-lg"
            style={{ backgroundColor: item.avatarColor || '#10b981' }}
          >
            {item.username}
          </span>
        </div>
      ))}
    </div>
  );
};
