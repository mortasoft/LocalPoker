import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { ChatMessage, QUICK_CHAT_MESSAGES } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { soundFX } from '../utils/sound';

interface RoomChatProps {
  open: boolean;
  /** drawer: overlay on phones/tablets · panel: fixed sidebar on desktop */
  variant?: 'drawer' | 'panel';
  messages: ChatMessage[];
  myUserId: string;
  onClose: () => void;
  onSendMessage: (text: string) => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export const RoomChat: React.FC<RoomChatProps> = ({
  open,
  variant = 'drawer',
  messages,
  myUserId,
  onClose,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages.length]);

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

  const body = (
    <div
      className={`h-full flex flex-col ${
        variant === 'panel'
          ? 'w-[340px] xl:w-[380px] border-l border-gold-400/15 bg-ink-900/85 backdrop-blur-xl'
          : 'w-full sm:w-[400px] vip-panel-gold sm:rounded-l-[28px] animate-sheet-up sm:animate-pop-in'
      }`}
    >
      <div className="flex items-center justify-between px-4 h-14 pt-[env(safe-area-inset-top)] box-content border-b border-white/5">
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

      <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-4 space-y-3 vip-scroll">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-2xl bg-gold-400/10 border border-gold-400/25 flex items-center justify-center text-gold-300 mb-3">
              <MessageCircle className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-stone-200">Aún no hay mensajes</p>
            <p className="text-xs text-stone-400 mt-1">¡Saluda a la mesa!</p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            if (msg.isSystem) {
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
                  <span className={`block text-[9px] mt-1 text-right ${isMe ? 'text-ink-950/60' : 'text-stone-500'}`}>
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-white/5 space-y-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-3 px-3">
          {QUICK_CHAT_MESSAGES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => {
                soundFX.playClick();
                onSendMessage(phrase);
              }}
              className="shrink-0 px-3 py-2 rounded-full btn-ghost text-xs font-semibold cursor-pointer"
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
