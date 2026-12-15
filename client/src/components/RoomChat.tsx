import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { ChatMessage, QUICK_CHAT_MESSAGES } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { soundFX } from '../utils/sound';

interface RoomChatProps {
  open: boolean;
  messages: ChatMessage[];
  myUserId: string;
  onClose: () => void;
  onSendMessage: (text: string) => void;
}

export const RoomChat: React.FC<RoomChatProps> = ({
  open,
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

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    soundFX.playClick();
    onSendMessage(clean);
    setDraft('');
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-xs">
      <div className="w-full sm:w-96 h-full bg-[#0b1220] border-l border-slate-800 flex flex-col animate-pop-in">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <h2 className="font-bold text-base text-slate-100">Chat de la mesa</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar chat"
            className="p-2 rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 vip-scroll">
          {messages.length === 0 ? (
            <p className="text-xs text-slate-300 text-center py-8">
              Aún no hay mensajes. ¡Saluda a la mesa!
            </p>
          ) : (
            messages.map((msg, idx) => {
              const isMe = msg.senderId === myUserId;
              return (
                <div
                  key={msg.id || `${msg.timestamp}-${idx}`}
                  className={`flex items-start gap-2 ${isMe ? 'flex-row-reverse text-right' : ''}`}
                >
                  <PlayerAvatarBadge
                    username={msg.sender}
                    avatarColor={msg.avatarColor}
                    avatarIcon={msg.avatarIcon}
                    size="xs"
                  />
                  <div
                    className={`max-w-[78%] rounded-2xl px-3 py-2 text-xs border ${
                      isMe
                        ? 'bg-emerald-950/80 border-emerald-700/60 text-emerald-50'
                        : 'bg-slate-900 border-slate-700 text-slate-100'
                    }`}
                  >
                    <span className="block text-[10px] font-semibold text-slate-300 mb-0.5">
                      {isMe ? 'Tú' : msg.sender}
                    </span>
                    <p className="break-words">{msg.text}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-slate-800 space-y-2.5 bg-[#080d17] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CHAT_MESSAGES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onSendMessage(phrase);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-100 cursor-pointer"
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
              placeholder="Escribe un mensaje..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              aria-label="Enviar mensaje"
              className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
