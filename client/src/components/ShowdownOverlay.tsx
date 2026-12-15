import React, { useEffect, useMemo } from 'react';
import { Crown, Trophy, X } from 'lucide-react';
import { PlayerState, ShowdownResults, ShowdownWinner } from '../types';
import { formatChips } from '../utils/format';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';

interface ShowdownOverlayProps {
  communityCards: string[];
  showdownResults: ShowdownResults;
  players: PlayerState[];
  myUserId: string;
  onClose: () => void;
}

const SUIT_META: Record<string, { symbol: string; color: string }> = {
  h: { symbol: '♥', color: '#c8102e' },
  d: { symbol: '♦', color: '#c8102e' },
  c: { symbol: '♣', color: '#111018' },
  s: { symbol: '♠', color: '#111018' },
};

function parseShortCard(card: string): { rank: string; symbol: string; color: string } | null {
  if (!card || card.length < 2) return null;
  const suitKey = card.slice(-1).toLowerCase();
  const rank = card.slice(0, -1).toUpperCase();
  const suit = SUIT_META[suitKey];
  if (!suit || !rank) return null;
  return { rank, symbol: suit.symbol, color: suit.color };
}

interface PlayingCardProps {
  card?: string;
  faceDown?: boolean;
  size?: 'sm' | 'md';
  highlighted?: boolean;
  delayMs?: number;
}

const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  highlighted = false,
  delayMs = 0,
}) => {
  const sizeClass =
    size === 'md'
      ? 'w-12 h-[68px] sm:w-14 sm:h-[80px] rounded-xl'
      : 'w-10 h-[56px] sm:w-11 sm:h-[62px] rounded-lg';

  const parsed = !faceDown && card ? parseShortCard(card) : null;

  if (faceDown || !parsed) {
    return (
      <div
        className={`${sizeClass} relative shrink-0 select-none overflow-hidden border border-gold-400/35 bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950 shadow-md animate-card-flip flex items-center justify-center`}
        style={{ animationDelay: `${delayMs}ms` }}
        aria-label="Carta oculta"
      >
        <div className="w-[72%] h-[76%] rounded border border-gold-400/25 flex items-center justify-center">
          <div className="w-2.5 h-2.5 rotate-45 border border-gold-300/45 bg-gold-400/15" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} relative shrink-0 select-none bg-[#fbf8f1] border transition-transform animate-card-flip ${
        highlighted
          ? 'border-gold-300 ring-2 ring-gold-300 shadow-[0_0_16px_rgba(233,199,106,0.55)] -translate-y-1'
          : 'border-stone-300/80 shadow-md'
      }`}
      style={{ animationDelay: `${delayMs}ms` }}
      aria-label={`${parsed.rank}${parsed.symbol}`}
    >
      <div
        className="absolute top-1 left-1.5 leading-none font-extrabold tracking-tight flex flex-col items-center"
        style={{ color: parsed.color }}
      >
        <span className={size === 'md' ? 'text-xs sm:text-sm' : 'text-[11px] sm:text-xs'}>
          {parsed.rank}
        </span>
        <span className={size === 'md' ? 'text-[10px] sm:text-xs -mt-0.5' : 'text-[9px] sm:text-[10px] -mt-0.5'}>
          {parsed.symbol}
        </span>
      </div>
      <div
        className="w-full h-full flex items-center justify-center leading-none"
        style={{ color: parsed.color }}
      >
        <span className={size === 'md' ? 'text-2xl sm:text-[28px] mt-1.5' : 'text-lg sm:text-xl mt-1.5'}>
          {parsed.symbol}
        </span>
      </div>
    </div>
  );
};

export const ShowdownOverlay: React.FC<ShowdownOverlayProps> = ({
  communityCards,
  showdownResults,
  players,
  myUserId,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const playerMap = useMemo(() => {
    const map = new Map<string, PlayerState>();
    for (const p of players) {
      map.set(p.id, p);
    }
    return map;
  }, [players]);

  const winnerMap = useMemo(() => {
    const map = new Map<string, ShowdownWinner>();
    for (const w of showdownResults.winners) {
      map.set(w.playerId, w);
    }
    return map;
  }, [showdownResults.winners]);

  const winningCardSet = useMemo(() => {
    const set = new Set<string>();
    for (const w of showdownResults.winners) {
      for (const c of w.cards) {
        set.add(c);
      }
    }
    return set;
  }, [showdownResults.winners]);

  const sortedHands = useMemo(() => {
    return [...showdownResults.allPlayerHands].sort((a, b) => {
      const winA = winnerMap.get(a.playerId);
      const winB = winnerMap.get(b.playerId);
      if (winA && !winB) return -1;
      if (!winA && winB) return 1;
      if (winA && winB && winA.amountWon !== winB.amountWon) {
        return winB.amountWon - winA.amountWon;
      }
      if (a.isFolded !== b.isFolded) return a.isFolded ? 1 : -1;
      return 0;
    });
  }, [showdownResults.allPlayerHands, winnerMap]);

  const rowBaseDelay = communityCards.length > 0 ? 220 + communityCards.length * 95 : 220;
  const isSplitPot = showdownResults.winners.length > 1;

  return (
    <div
      className="fixed inset-0 z-40 bg-ink-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Resultado de la mano"
        onClick={(e) => e.stopPropagation()}
        className="vip-panel-gold rounded-3xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden animate-showdown-panel"
      >
        {/* Header + Winner Banner */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-gold-400/15 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-gold-200 font-display font-bold text-xs sm:text-sm uppercase tracking-[0.2em]">
              <Trophy className="w-4 h-4 text-gold-300 shrink-0" />
              <span>{isSplitPot ? 'Bote dividido' : 'Resultado de la mano'}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Ver mesa"
              className="icon-btn !min-w-9 !min-h-9"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            {showdownResults.winners.map((w) => {
              const pInfo = playerMap.get(w.playerId);
              const isMe = w.playerId === myUserId;
              const winReason =
                w.handName === 'Todos se retiraron'
                  ? 'Todos se retiraron'
                  : `Ganó con ${w.handName}`;
              return (
                <div
                  key={w.playerId}
                  className="rounded-2xl bg-gold-500/15 border border-gold-400/40 px-3 py-2 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatarBadge
                      username={w.username}
                      avatarColor={pInfo?.avatarColor}
                      avatarIcon={pInfo?.avatarIcon}
                      size="sm"
                      ring={false}
                    />
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-extrabold text-stone-50 truncate">
                        {isMe ? `${w.username} (Tú)` : w.username}
                      </p>
                      <p className="text-xs font-semibold text-gold-100 truncate">
                        {winReason}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm sm:text-base font-extrabold text-gold-200 tabular">
                    +{formatChips(w.amountWon)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Body: Community Cards + Player Rows */}
        <div className="flex-1 min-h-0 overflow-y-auto vip-scroll px-4 sm:px-5 py-3.5 space-y-4">
          {/* Community Cards */}
          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-[0.18em] text-stone-300 font-bold">
              Cartas de la mesa
            </h3>
            {communityCards.length > 0 ? (
              <div className="rounded-2xl vip-inset px-3 py-3 flex items-center justify-center gap-1.5 sm:gap-2.5 flex-wrap">
                {communityCards.map((card, idx) => (
                  <PlayingCard
                    key={`${card}-${idx}`}
                    card={card}
                    size="md"
                    highlighted={winningCardSet.has(card)}
                    delayMs={120 + idx * 95}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl vip-inset px-3 py-2.5 text-center text-xs font-medium text-stone-400">
                Sin cartas comunitarias
              </div>
            )}
          </section>

          {/* Player Hands (separate row per player) */}
          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-[0.18em] text-stone-300 font-bold">
              Cartas de cada jugador
            </h3>
            <div className="space-y-2">
              {sortedHands.map((hand, idx) => {
                const win = winnerMap.get(hand.playerId);
                const pInfo = playerMap.get(hand.playerId);
                const isMe = hand.playerId === myUserId;
                const rowDelay = rowBaseDelay + idx * 110;

                const rowStyle = win
                  ? 'bg-gold-500/12 border-gold-400/45'
                  : hand.isFolded
                    ? 'bg-white/[0.02] border-white/[0.06] opacity-75'
                    : 'bg-white/[0.04] border-white/10';

                return (
                  <div
                    key={hand.playerId}
                    className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2.5 animate-showdown-row ${rowStyle}`}
                    style={{ animationDelay: `${rowDelay}ms` }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <PlayerAvatarBadge
                        username={hand.username}
                        avatarColor={pInfo?.avatarColor}
                        avatarIcon={pInfo?.avatarIcon}
                        size="sm"
                        ring={false}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-bold text-stone-100 truncate">
                            {hand.username}
                          </span>
                          {isMe && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white/10 text-stone-200">
                              Tú
                            </span>
                          )}
                          {win && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-gold-400/20 border border-gold-300/40 text-gold-200">
                              <Crown className="w-3 h-3" />
                              Ganador
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] sm:text-xs text-stone-300 truncate mt-0.5">
                          {hand.handName || (hand.isFolded ? 'Retirado' : '')}
                          {win && (
                            <span className="text-gold-200 font-bold tabular ml-1.5">
                              +{formatChips(win.amountWon)}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {hand.cards.length > 0 ? (
                        hand.cards.map((card, cardIdx) => (
                          <PlayingCard
                            key={`${hand.playerId}-${card}-${cardIdx}`}
                            card={card}
                            size="sm"
                            highlighted={Boolean(win) && winningCardSet.has(card)}
                            delayMs={rowDelay + 90 + cardIdx * 80}
                          />
                        ))
                      ) : (
                        <>
                          <PlayingCard faceDown size="sm" delayMs={rowDelay + 90} />
                          <PlayingCard faceDown size="sm" delayMs={rowDelay + 170} />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-white/10 flex items-center justify-between gap-3 shrink-0 bg-ink-950/60">
          <span className="flex items-center gap-2 text-xs font-semibold text-stone-300">
            <span className="w-1.5 h-1.5 rounded-full bg-gold-300 animate-pulse" />
            Preparando la siguiente mano…
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-onyx px-3.5 py-2 text-xs"
          >
            Ver mesa
          </button>
        </div>
      </div>
    </div>
  );
};
