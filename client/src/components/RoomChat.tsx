import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Send, Trophy, X } from 'lucide-react';
import { ChatMessage, DealerMessageMeta, QUICK_CHAT_MESSAGES } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { soundFX } from '../utils/sound';
import { STAGE_LABELS, formatChips } from '../utils/format';

interface RoomChatProps {
  open: boolean;
  /** drawer: overlay on phones/tablets · panel: fixed sidebar on desktop */
  variant?: 'drawer' | 'panel';
  messages: ChatMessage[];
  myUserId: string;
  onClose: () => void;
  onSendMessage: (text: string) => void;
}

type ChatFilter = 'all' | 'chat' | 'history';

const SUIT_META: Record<string, { symbol: string; color: string }> = {
  h: { symbol: '♥', color: '#c8102e' },
  d: { symbol: '♦', color: '#c8102e' },
  c: { symbol: '♣', color: '#111018' },
  s: { symbol: '♠', color: '#111018' },
};

const ACTION_BADGE_STYLE: Record<string, { label: string; cls: string }> = {
  FOLD: {
    label: 'RETIRA',
    cls: 'bg-ruby-600/30 border-ruby-400/40 text-ruby-200',
  },
  CHECK: {
    label: 'PASA',
    cls: 'bg-slate-600/30 border-slate-400/35 text-slate-200',
  },
  CALL: {
    label: 'IGUALA',
    cls: 'bg-sky-600/30 border-sky-400/40 text-sky-200',
  },
  RAISE: {
    label: 'SUBE',
    cls: 'bg-felt-600/35 border-felt-400/45 text-felt-200',
  },
  'ALL-IN': {
    label: 'ALL-IN',
    cls: 'bg-gold-500/25 border-gold-300/50 text-gold-100',
  },
};

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

const MiniCardBadge: React.FC<{ card: string }> = ({ card }) => {
  if (!card || card.length < 2) return null;
  const suitKey = card.slice(-1).toLowerCase();
  const rank = card.slice(0, -1).toUpperCase();
  const suit = SUIT_META[suitKey];
  if (!suit || !rank) return null;

  return (
    <span
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#fbf8f1] border border-stone-300/80 text-[11px] font-extrabold leading-none shadow-xs"
      style={{ color: suit.color }}
    >
      <span>{rank}</span>
      <span>{suit.symbol}</span>
    </span>
  );
};

const DealerHistoryEntry: React.FC<{
  meta: DealerMessageMeta;
  timestamp: number;
  fallbackText: string;
}> = ({ meta, timestamp, fallbackText }) => {
  if (meta.kind === 'deal') {
    return (
      <div className="py-1.5 space-y-1">
        <div className="flex items-center gap-2">
          <span className="h-px flex-1 bg-gold-400/30" />
          <span className="text-[11px] font-display uppercase tracking-[0.18em] text-gold-200 shrink-0">
            Nueva mano
          </span>
          <span className="h-px flex-1 bg-gold-400/30" />
        </div>
        {meta.blindsInfo && (
          <p className="text-[11px] text-stone-300 text-center tabular">{meta.blindsInfo}</p>
        )}
      </div>
    );
  }

  if (meta.kind === 'stage') {
    const stageName = meta.stage ? STAGE_LABELS[meta.stage] || meta.stage : '';
    return (
      <div className="rounded-xl bg-felt-700/25 border border-felt-400/25 px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-felt-200">
            {stageName}
          </span>
          {typeof meta.pot === 'number' && (
            <span className="text-[11px] font-semibold text-gold-200 tabular">
              Bote {formatChips(meta.pot)}
            </span>
          )}
        </div>
        {meta.communityCards && meta.communityCards.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {meta.communityCards.map((c, idx) => (
              <MiniCardBadge key={`${c}-${idx}`} card={c} />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (meta.kind === 'action') {
    const badge = (meta.action && ACTION_BADGE_STYLE[meta.action]) || {
      label: meta.action || 'ACCIÓN',
      cls: 'bg-white/10 border-white/20 text-stone-200',
    };
    return (
      <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-2.5 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold tracking-wider ${badge.cls}`}
          >
            {badge.label}
          </span>
          <span className="text-xs font-bold text-stone-100 truncate">
            {meta.actor || fallbackText}
          </span>
          {typeof meta.amount === 'number' && (
            <span className="text-xs font-extrabold text-gold-200 tabular shrink-0">
              {formatChips(meta.amount)}
            </span>
          )}
        </div>
        <span className="text-[10px] text-stone-400 tabular shrink-0">
          {formatTime(timestamp)}
        </span>
      </div>
    );
  }

  if (meta.kind === 'showdown' && meta.winners && meta.winners.length > 0) {
    const isSplit = meta.winners.length > 1;
    return (
      <div className="rounded-2xl bg-gold-500/12 border border-gold-400/35 px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.15em] text-gold-200">
            <Trophy className="w-3.5 h-3.5 text-gold-300" />
            {isSplit ? 'Bote dividido' : 'Ganador'}
          </span>
          <span className="text-[10px] text-stone-400 tabular">{formatTime(timestamp)}</span>
        </div>
        <div className="space-y-1">
          {meta.winners.map((w, idx) => (
            <div key={`${w.name}-${idx}`} className="text-xs leading-snug">
              <span className="font-bold text-stone-100">{w.name}</span>{' '}
              <span className="font-extrabold text-gold-200 tabular">
                +{formatChips(w.amountWon)}
              </span>
              {w.handName && (
                <span className="text-stone-300"> · {w.handName}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center">
      <span className="text-[11px] text-stone-300 bg-white/[0.04] border border-white/[0.07] rounded-full px-3 py-1 text-center">
        {fallbackText}
      </span>
    </div>
  );
};

export const RoomChat: React.FC<RoomChatProps> = ({
  open,
  variant = 'drawer',
  messages,
  myUserId,
  onClose,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('all');
  const listRef = useRef<HTMLDivElement | null>(null);

  const visibleMessages = useMemo(() => {
    if (filter === 'chat') return messages.filter((m) => !m.isSystem);
    if (filter === 'history') return messages.filter((m) => Boolean(m.isSystem));
    return messages;
  }, [messages, filter]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, visibleMessages.length, filter]);

  useEffect(() => {
    if (!open || variant !== 'drawer') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, variant, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    soundFX.playClick();
    onSendMessage(clean);
    setDraft('');
  };

  const emptyTitle =
    filter === 'history'
      ? 'Aún no hay acciones'
      : filter === 'chat'
        ? 'Aún no hay mensajes de chat'
        : 'Aún no hay mensajes';

  const emptyHint =
    filter === 'history'
      ? 'Las jugadas de la mesa aparecerán aquí.'
      : '¡Saluda a la mesa!';

  const body = (
    <div
      className={`h-full flex flex-col ${
        variant === 'panel'
          ? 'w-[340px] xl:w-[380px] border-l border-gold-400/15 bg-ink-900/85 backdrop-blur-xl'
          : 'w-full sm:w-[400px] vip-panel-gold sm:rounded-l-[28px] animate-sheet-up sm:animate-pop-in'
      }`}
    >
      <div className="px-4 pt-[env(safe-area-inset-top)] border-b border-white/5 shrink-0">
        <div className="flex items-center justify-between h-14">
          <h2 className="flex items-center gap-2 font-display text-sm tracking-[0.18em] uppercase text-gold-100">
            <MessageCircle className="w-4 h-4 text-gold-300" />
            Chat de la mesa
          </h2>
          {variant === 'drawer' && (
            <button type="button" onClick={onClose} aria-label="Cerrar chat" className="icon-btn !min-w-9 !min-h-9">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 pb-2.5" role="tablist" aria-label="Filtrar mensajes">
          {(
            [
              { id: 'all', label: 'Todo' },
              { id: 'chat', label: 'Chat' },
              { id: 'history', label: 'Historial' },
            ] as { id: ChatFilter; label: string }[]
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-gold-400/20 border border-gold-300/40 text-gold-100'
                    : 'bg-white/[0.03] border border-transparent text-stone-300 hover:bg-white/[0.06]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2 vip-scroll">
        {visibleMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-2xl bg-gold-400/10 border border-gold-400/25 flex items-center justify-center text-gold-300 mb-3">
              <MessageCircle className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-stone-200">{emptyTitle}</p>
            <p className="text-xs text-stone-400 mt-1">{emptyHint}</p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            if (msg.isSystem) {
              if (msg.systemMeta) {
                return (
                  <DealerHistoryEntry
                    key={msg.id || `${msg.timestamp}-${idx}`}
                    meta={msg.systemMeta}
                    timestamp={msg.timestamp}
                    fallbackText={msg.text}
                  />
                );
              }
              return (
                <div key={msg.id || `${msg.timestamp}-${idx}`} className="flex justify-center">
                  <span className="text-[11px] text-stone-300 bg-white/[0.04] border border-white/[0.07] rounded-full px-3 py-1 text-center">
                    {msg.text}
                  </span>
                </div>
              );
            }
            const isMe = msg.senderId === myUserId;
            return (
              <div
                key={msg.id || `${msg.timestamp}-${idx}`}
                className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : ''}`}
              >
                {!isMe && (
                  <PlayerAvatarBadge
                    username={msg.sender}
                    avatarColor={msg.avatarColor}
                    avatarIcon={msg.avatarIcon}
                    size="xs"
                  />
                )}
                <div
                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
                    isMe
                      ? 'bg-gradient-to-b from-gold-300 to-gold-500 text-ink-950 rounded-br-md'
                      : 'bg-white/[0.06] border border-white/[0.06] text-stone-100 rounded-bl-md'
                  }`}
                >
                  {!isMe && (
                    <span className="block text-[11px] font-bold text-gold-300 mb-0.5">{msg.sender}</span>
                  )}
                  <p className="break-words leading-snug">{msg.text}</p>
                  <span className={`block text-[9px] mt-1 text-right ${isMe ? 'text-ink-950/60' : 'text-stone-400'}`}>
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-white/5 space-y-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_CHAT_MESSAGES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => {
                soundFX.playClick();
                onSendMessage(phrase);
              }}
              className="px-2.5 py-1.5 rounded-full btn-ghost text-[11px] font-semibold cursor-pointer leading-tight"
            >
              {phrase}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={500}
            placeholder="Escribe un mensaje…"
            aria-label="Mensaje"
            className="vip-input !py-2.5 !rounded-full"
          />
          <button
            type="submit"
            aria-label="Enviar mensaje"
            disabled={!draft.trim()}
            className="btn btn-gold !rounded-full w-12 h-12 shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );

  if (variant === 'panel') return body;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end items-end sm:items-stretch bg-black/60 backdrop-blur-sm animate-fade-in"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:w-auto h-[85dvh] sm:h-full rounded-t-[28px] sm:rounded-none overflow-hidden">
        {body}
      </div>
    </div>
  );
};
