import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  ChevronLeft,
  Coins,
  Copy,
  Link2,
  Menu,
  MessageCircle,
  Minus,
  Plus,
  Share2,
  Smile,
  Trophy,
} from 'lucide-react';
import { ChatMessage, TABLE_REACTIONS, TableState } from '../types';
import { PhaserTableCanvas } from '../game/PhaserTableCanvas';
import { AudioSettingsPanel } from './AudioControls';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { FloatingReactions } from './FloatingReactions';
import { RoomChat } from './RoomChat';
import { ShowdownOverlay } from './ShowdownOverlay';
import { Sheet } from './ui/Sheet';
import { ChipIcon } from './ui/ChipIcon';
import { soundFX } from '../utils/sound';
import { loungeMusic } from '../utils/music';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { STAGE_LABELS, formatChips, tierForBlinds } from '../utils/format';
import { buildTableNarration } from '../utils/tableNarrator';
import { calculateWinProbability } from '../utils/winProbability';

interface GameRoomScreenProps {
  lobbyId: string;
  myUserId: string;
  socket: Socket | null;
  connected: boolean;
  tableState: TableState | null;
  messages: ChatMessage[];
  onLeave: () => void;
  musicEnabled: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  onToggleMusic: () => void;
  onChangeMusicVolume: (v: number) => void;
  onToggleSfx: () => void;
}

type PreAction = 'check_fold' | 'check' | 'call_any' | null;

export const GameRoomScreen: React.FC<GameRoomScreenProps> = ({
  lobbyId,
  myUserId,
  socket,
  connected,
  tableState,
  messages,
  onLeave,
  musicEnabled,
  musicVolume,
  sfxMuted,
  onToggleMusic,
  onChangeMusicVolume,
  onToggleSfx,
}) => {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const isShort = useMediaQuery('(max-height: 520px)');
  const isPortrait = useMediaQuery('(orientation: portrait)');
  const sideDock = isShort && !isPortrait;

  const [chatOpen, setChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [raiseAmount, setRaiseAmount] = useState(40);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [preAction, setPreAction] = useState<PreAction>(null);
  const [dismissedShowdownSeq, setDismissedShowdownSeq] = useState<number | null>(null);
  const [floatingChat, setFloatingChat] = useState<ChatMessage[]>([]);
  const lastSeenMsgCountRef = useRef(messages.length);

  useEffect(() => {
    if (messages.length > lastSeenMsgCountRef.current) {
      const newMsgs = messages.slice(lastSeenMsgCountRef.current);
      if (!chatOpen) {
        setFloatingChat((prev) => [...prev, ...newMsgs].slice(-3));
        newMsgs.forEach((msg) => {
          setTimeout(() => {
            setFloatingChat((prev) => prev.filter((m) => m.id !== msg.id));
          }, 4000);
        });
      }
    }
    lastSeenMsgCountRef.current = messages.length;
  }, [messages, chatOpen]);

  useEffect(() => {
    if (tableState?.stage !== 'SHOWDOWN') {
      setDismissedShowdownSeq(null);
    }
  }, [tableState?.stage]);

  const chatVisible = isDesktop || chatOpen;

  /* ───────── unread counter ───────── */
  useEffect(() => {
    if (chatVisible) setUnreadCount(0);
  }, [chatVisible]);

  const prevMsgCount = useRef(messages.length);
  useEffect(() => {
    if (messages.length > prevMsgCount.current && !chatVisible) {
      const addedPlayerMessages = messages
        .slice(prevMsgCount.current)
        .filter((m) => !m.isSystem).length;
      if (addedPlayerMessages > 0) {
        setUnreadCount((c) => c + addedPlayerMessages);
      }
    }
    prevMsgCount.current = messages.length;
  }, [messages, chatVisible]);

  /* ───────── turn timer ───────── */
  useEffect(() => {
    const deadline = tableState?.turnDeadline;
    if (!deadline || !tableState || tableState.stage === 'WAITING' || tableState.stage === 'SHOWDOWN') {
      setSecondsLeft(null);
      return;
    }
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [tableState]);

  /* ───────── derived state ───────── */
  const me = useMemo(
    () => tableState?.players.find((p) => p.id === myUserId) ?? null,
    [tableState, myUserId]
  );

  const inHand = Boolean(
    tableState && tableState.stage !== 'WAITING' && tableState.stage !== 'SHOWDOWN'
  );

  const isMyTurn = useMemo(() => {
    if (!tableState || !inHand || tableState.currentTurn < 0) return false;
    return tableState.players[tableState.currentTurn]?.id === myUserId;
  }, [tableState, inHand, myUserId]);

  const maxBet = me ? me.chips + me.currentBet : 0;
  const highest = tableState?.currentHighestBet ?? 0;
  const minRaiseTarget = tableState
    ? Math.min(maxBet, Math.max(tableState.minRaise, highest + 1))
    : 20;
  const toCall = tableState && me ? Math.max(0, highest - me.currentBet) : 0;
  const canCheck = toCall === 0;
  const canRaise = Boolean(me && maxBet > highest);
  const bb = tableState?.bigBlind ?? 20;
  const pot = tableState?.pot ?? 0;

  const amInHand = Boolean(me && inHand && !me.isFolded && !me.isAllIn && me.cards.length > 0);

  /* ───────── adaptive music: tension layer ───────── */
  useEffect(() => {
    if (!tableState || !inHand) {
      loungeMusic.setIntensity('calm');
      return;
    }
    const live = tableState.players.filter((p) => p.cards.length > 0 && !p.isFolded);
    const headsUp = live.length === 2;
    const allIn = live.some((p) => p.isAllIn);
    const bigPot = tableState.pot >= tableState.bigBlind * 40;
    loungeMusic.setIntensity(headsUp || allIn || bigPot ? 'tension' : 'calm');
  }, [tableState, inHand]);

  useEffect(() => () => loungeMusic.setIntensity('calm'), []);

  /* ───────── countdown ticks on my last seconds ───────── */
  useEffect(() => {
    if (isMyTurn && secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 5) {
      soundFX.playTimerTick(secondsLeft <= 2);
    }
  }, [secondsLeft, isMyTurn]);

  useEffect(() => {
    setRaiseAmount(minRaiseTarget);
    if (!isMyTurn) setRaiseOpen(false);
  }, [minRaiseTarget, isMyTurn]);

  /* ───────── actions ───────── */
  const emitAction = useCallback(
    (action: 'fold' | 'check' | 'call' | 'raise', amount?: number) => {
      if (!socket) return;
      socket.emit('game_action', amount !== undefined ? { action, amount } : { action });
      setRaiseOpen(false);
    },
    [socket]
  );

  // Pre-actions: clear when no longer valid
  useEffect(() => {
    if (!amInHand) setPreAction(null);
  }, [amInHand]);

  useEffect(() => {
    if (preAction === 'check' && toCall > 0) setPreAction(null);
  }, [preAction, toCall]);

  // Execute pre-action when my turn arrives; otherwise buzz the phone
  const prevMyTurn = useRef(false);
  useEffect(() => {
    if (isMyTurn && !prevMyTurn.current) {
      if (preAction) {
        const pa = preAction;
        setPreAction(null);
        if (pa === 'check_fold') emitAction(canCheck ? 'check' : 'fold');
        else if (pa === 'check' && canCheck) emitAction('check');
        else if (pa === 'call_any') emitAction(canCheck ? 'check' : 'call');
      } else if ('vibrate' in navigator) {
        try {
          navigator.vibrate?.(60);
        } catch {
          /* ignore */
        }
      }
    }
    prevMyTurn.current = isMyTurn;
  }, [isMyTurn, preAction, canCheck, emitAction]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    if (!isMyTurn) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'f') emitAction('fold');
      else if (k === 'c' || k === ' ') {
        e.preventDefault();
        emitAction(canCheck ? 'check' : 'call');
      } else if (k === 'r' && canRaise) {
        if (raiseOpen) emitAction('raise', raiseAmount);
        else setRaiseOpen(true);
      } else if (k === 'escape') setRaiseOpen(false);
      else if (k === 'enter' && raiseOpen) emitAction('raise', raiseAmount);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMyTurn, canCheck, canRaise, raiseOpen, raiseAmount, emitAction]);

  const readyCount = tableState?.players.filter((p) => p.isReady && p.isActive).length ?? 0;
  const activeCount = tableState?.players.filter((p) => p.isActive).length ?? 0;
  const champion = useMemo(() => {
    if (!tableState || tableState.stage !== 'WAITING') return null;
    if (tableState.players.length < 2) return null;
    const withChips = tableState.players.filter((p) => p.chips > 0);
    if (withChips.length !== 1) return null;
    const othersCannotRebuy = tableState.players
      .filter((p) => p.chips <= 0)
      .every((p) => tableState.allowRebuy === false || p.rebuysRemaining === 0);
    return othersCannotRebuy ? withChips[0] : null;
  }, [tableState]);

  const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(lobbyId)}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      soundFX.playClick();
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Comparte este enlace:', inviteUrl);
    }
  };

  const handleShare = () => {
    soundFX.playClick();
    setInviteOpen(true);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(lobbyId);
      soundFX.playClick();
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const requestLeave = () => {
    soundFX.playClick();
    if (amInHand) setLeaveConfirmOpen(true);
    else onLeave();
  };

  const turnPlayerName =
    tableState && tableState.currentTurn >= 0 ? tableState.players[tableState.currentTurn]?.username : null;

  const tier = tableState ? tierForBlinds(tableState.bigBlind) : null;

  const clampRaise = (v: number) => Math.min(maxBet, Math.max(minRaiseTarget, Math.round(v)));
  const presets: { label: string; value: number }[] =
    tableState?.stage === 'PRE_FLOP' && highest <= bb
      ? [
        { label: '2.5 BB', value: clampRaise(bb * 2.5) },
        { label: '3 BB', value: clampRaise(bb * 3) },
        { label: '4 BB', value: clampRaise(bb * 4) },
        { label: 'Bote', value: clampRaise(highest + pot + toCall) },
      ]
      : [
        { label: '½ Bote', value: clampRaise(highest + (pot + toCall) / 2) },
        { label: '¾ Bote', value: clampRaise(highest + ((pot + toCall) * 3) / 4) },
        { label: 'Bote', value: clampRaise(highest + pot + toCall) },
        { label: 'Mín', value: minRaiseTarget },
      ];

  const raisePct =
    maxBet > minRaiseTarget ? ((raiseAmount - minRaiseTarget) / (maxBet - minRaiseTarget)) * 100 : 100;

  const btnH = isShort ? 'min-h-[46px]' : 'min-h-[56px]';

  const winners = tableState?.stage === 'SHOWDOWN' ? tableState.showdownResults?.winners ?? [] : [];
  const showdownSeq =
    tableState?.stage === 'SHOWDOWN' ? (tableState.lastEvent?.seq ?? -1) : null;
  const showdownOpen =
    tableState?.stage === 'SHOWDOWN' &&
    Boolean(tableState.showdownResults && tableState.showdownResults.winners.length > 0) &&
    dismissedShowdownSeq !== showdownSeq;
  const narration = useMemo(() => buildTableNarration(tableState, myUserId), [tableState, myUserId]);

  const winProb = useMemo(() => {
    if (
      !tableState ||
      tableState.showWinProbability === false ||
      !inHand ||
      !me ||
      me.isFolded ||
      me.cards.length < 2 ||
      me.cards.includes('?')
    ) {
      return null;
    }
    const opponentsCount = tableState.players.filter(
      (p) => p.id !== myUserId && !p.isFolded && p.cards.length > 0
    ).length;
    return calculateWinProbability(me.cards, tableState.communityCards, opponentsCount);
  }, [tableState, inHand, me, myUserId]);

  /* ───────── render ───────── */
  const narrativeBanner = tableState ? (
    <div
      className={`rounded-xl px-3 py-1.5 border ${
        narration.isMyTurn
          ? 'bg-felt-600/20 border-felt-400/40'
          : 'bg-white/[0.04] border-white/10'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p
          className={`text-xs font-bold leading-snug ${
            narration.isMyTurn ? 'text-felt-200' : 'text-stone-100'
          }`}
        >
          {narration.headline}
        </p>
        {narration.nextLabel && (
          <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 border border-sky-400/35 text-sky-200">
            Siguiente: {narration.nextLabel}
          </span>
        )}
      </div>
      {narration.detail && (
        <p className="text-[11px] text-stone-300 leading-snug mt-0.5">
          {narration.detail}
        </p>
      )}
    </div>
  ) : null;

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex vip-room-bg">
      <div className="flex-1 min-w-0 relative flex flex-col">
        {/* ═════ Top bar ═════ */}
        <header className="shrink-0 z-30 pt-[env(safe-area-inset-top)]">
          <div className="h-14 px-2.5 sm:px-4 flex items-center gap-2">
            <button type="button" onClick={requestLeave} aria-label="Salir de la mesa" className="icon-btn">
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 flex items-center gap-2.5 px-1">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${connected ? 'bg-felt-400 shadow-[0_0_8px_rgba(47,168,116,0.9)]' : 'bg-ruby-500 animate-pulse'
                  }`}
                title={connected ? 'Conectado' : 'Reconectando'}
              />
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold tracking-[0.2em] text-gold-100 text-sm sm:text-base">
                    {lobbyId}
                  </span>
                  {tier && (
                    <span
                      className="hidden sm:inline px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-white/5 border border-white/10"
                      style={{ color: tier.accent }}
                    >
                      {tier.name}
                    </span>
                  )}
                </div>
                <div className="text-[10px] sm:text-[11px] text-stone-400 tabular truncate">
                  {tableState
                    ? `Ciegas ${tableState.smallBlind}/${tableState.bigBlind} · ${STAGE_LABELS[tableState.stage]}`
                    : connected
                      ? 'Sentándote…'
                      : 'Reconectando…'}
                </div>
              </div>
            </div>

            {!isDesktop && (
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setChatOpen(true);
                }}
                aria-label="Abrir chat"
                className="icon-btn relative"
              >
                <MessageCircle className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full btn-gold text-[10px] font-extrabold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setMenuOpen(true);
              }}
              aria-label="Menú de la mesa"
              className="icon-btn"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        <div className={`flex-1 min-h-0 flex ${sideDock ? 'flex-row' : 'flex-col'}`}>
          {/* ═════ Table ═════ */}
          <main className="flex-1 relative min-h-0 min-w-0">
            <PhaserTableCanvas tableState={tableState} myUserId={myUserId} />
            {/* Spectator banner */}
            {tableState && !me && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 rounded-full bg-ink-950/85 border border-gold-400/35 px-3.5 py-1 text-[11px] font-semibold text-gold-200 backdrop-blur">
                Modo espectador · Observando mesa ({tableState.players.length}/8)
              </div>
            )}

            <FloatingReactions socket={socket} />

            {/* Mobile floating chat toasts */}
            {!chatOpen && floatingChat.length > 0 && (
              <div className="sm:hidden pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-30 w-[min(90%,360px)] flex flex-col gap-1.5">
                {floatingChat.map((msg, idx) => (
                  <div
                    key={msg.id ?? `${msg.sender}-${idx}`}
                    className="rounded-xl bg-ink-950/85 backdrop-blur-md border border-gold-400/25 px-3 py-1.5 shadow-lg animate-pop-in text-xs text-stone-100 truncate"
                  >
                    <span className="font-bold text-gold-300 mr-1.5">{msg.sender}:</span>
                    <span>{msg.text}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Showdown banner */}
            {!showdownOpen && winners.length > 0 && isPortrait && !isDesktop && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 w-[min(92%,420px)] animate-pop-in">
                <div className="rounded-2xl vip-panel-gold px-4 py-3 text-center">
                  <div className="flex items-center justify-center gap-2 text-gold-300 font-display font-bold text-[11px] uppercase tracking-[0.25em]">
                    <Trophy className="w-4 h-4" />
                    <span>{winners.length > 1 ? 'Bote dividido' : 'Ganador'}</span>
                  </div>
                  {winners.map((w) => (
                    <p key={w.playerId} className="mt-1 text-sm sm:text-base font-bold text-stone-50 truncate">
                      {w.playerId === myUserId ? 'Tú' : w.username}{' '}
                      <span className="gold-text tabular">+{formatChips(w.amountWon)}</span>
                      {w.handName && <span className="text-stone-300 font-semibold"> · {w.handName}</span>}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {!connected && (
              <div className="absolute inset-x-0 top-2 z-30 flex justify-center pointer-events-none">
                <div className="px-3.5 py-1.5 rounded-full bg-ruby-700/90 border border-ruby-500/60 text-xs font-bold text-white animate-pulse">
                  Reconectando con la mesa…
                </div>
              </div>
            )}

            {/* Live Win Probability pill (bottom-left above action dock) */}
            {winProb && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-20 animate-fade-in">
                <div className="rounded-2xl bg-ink-950/88 backdrop-blur-md border border-gold-400/25 px-3 py-2 shadow-xl min-w-[116px]">
                  <div className="flex items-baseline justify-between gap-2.5">
                    <span className="text-[10px] uppercase tracking-[0.16em] text-stone-400 font-semibold">
                      Victoria
                    </span>
                    <span
                      className={`text-sm sm:text-base font-extrabold tabular ${
                        winProb.equityPct >= 60
                          ? 'text-felt-300'
                          : winProb.equityPct >= 35
                            ? 'text-gold-200'
                            : 'text-ruby-400'
                      }`}
                    >
                      {winProb.equityPct}%
                    </span>
                  </div>
                  <div className="mt-1 h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        winProb.equityPct >= 60
                          ? 'bg-felt-400'
                          : winProb.equityPct >= 35
                            ? 'bg-gold-300'
                            : 'bg-ruby-500'
                      }`}
                      style={{ width: `${winProb.equityPct}%` }}
                    />
                  </div>
                  {winProb.currentHandName && (
                    <p className="text-[10px] font-semibold text-stone-300 mt-1 truncate max-w-[140px]">
                      {winProb.currentHandName}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Floating Reactions trigger (bottom-right above action dock) */}
            <div className="absolute bottom-3 right-3 z-30">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setReactionsOpen((v) => !v);
                }}
                aria-label="Reacciones"
                aria-expanded={reactionsOpen}
                className="icon-btn shadow-lg"
              >
                <Smile className="w-5 h-5 text-gold-300" />
              </button>
              {reactionsOpen && (
                <>
                  <div className="fixed inset-0 z-40" onPointerDown={() => setReactionsOpen(false)} />
                  <div className="absolute right-0 bottom-full mb-2 z-50 p-2 rounded-2xl vip-panel-gold grid grid-cols-4 gap-1 w-52 animate-pop-in">
                    {TABLE_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          socket?.emit('table_reaction', emoji);
                          setReactionsOpen(false);
                        }}
                        className="h-11 rounded-xl hover:bg-white/10 active:scale-90 transition text-2xl flex items-center justify-center cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </main>

          {/* ═════ Action dock ═════ */}
          <footer
            className={`shrink-0 z-30 vip-glass ${sideDock
                ? 'w-[236px] border-y-0 border-r-0 rounded-l-[24px] px-2.5 py-2.5 pr-[max(0.625rem,env(safe-area-inset-right))] flex flex-col overflow-y-auto no-scrollbar'
                : 'border-x-0 border-b-0 rounded-t-[24px] px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
              }`}
          >
            <div className={`${sideDock ? 'w-full mt-auto' : 'max-w-2xl mx-auto'} space-y-2.5`}>
              {/* Waiting for the hand to start */}
              {tableState?.stage === 'WAITING' && (
                <div className="space-y-2">
                  {narrativeBanner}
                  <div className={`flex flex-col gap-2.5 ${sideDock ? '' : 'sm:flex-row sm:items-center'}`}>
                    <div className="flex items-center justify-between sm:justify-start gap-3 px-1 flex-1">
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.18em] text-stone-400 font-semibold">Jugadores listos</p>
                        <p className="text-sm font-bold text-stone-100 tabular">
                          <span className="text-gold-200">{readyCount}</span>
                          <span className="text-stone-500"> / {activeCount}</span>
                          {activeCount < 2 && <span className="text-stone-400 font-medium text-xs ml-2">· mínimo 2</span>}
                        </p>
                      </div>
                      {me && (
                        <div className="text-right sm:hidden">
                          <p className="text-[10px] uppercase tracking-[0.18em] text-stone-400 font-semibold">Tus fichas</p>
                          <p className="text-sm font-bold gold-text tabular">{formatChips(me.chips)}</p>
                        </div>
                      )}
                    </div>

                    <div className={`flex gap-2 ${sideDock ? 'flex-col' : 'items-center'}`}>
                      {activeCount < 2 && (
                        <button type="button" onClick={handleShare} className={`btn btn-onyx flex-1 sm:flex-none px-4 ${btnH} text-sm`}>
                          <Share2 className="w-4 h-4 text-gold-300" />
                          Invitar
                        </button>
                      )}
                      {me && me.chips <= 0 && (
                        tableState?.allowRebuy !== false && me.rebuysRemaining !== 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playRebuy();
                              socket?.emit('player_rebuy');
                            }}
                            className={`btn btn-onyx flex-1 sm:flex-none px-4 ${btnH} text-sm`}
                          >
                            <Coins className="w-4 h-4 text-gold-300" />
                            Recargar {formatChips(tableState?.startingChips ?? 10000)}
                            {me.rebuysRemaining !== null && me.rebuysRemaining !== undefined && (
                              <span className="text-[11px] text-gold-300/80 ml-1">({me.rebuysRemaining})</span>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-amber-300/90 px-3 py-2 rounded-xl vip-inset text-center">
                            {tableState?.allowRebuy === false ? 'Sin recargas en esta mesa' : 'Sin recargas disponibles'}
                          </span>
                        )
                      )}
                      {me && me.chips > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            socket?.emit('toggle_sit_out');
                          }}
                          className={`btn flex-1 sm:flex-none px-4 ${btnH} text-sm ${
                            me.isSittingOut ? 'btn-gold' : 'btn-onyx'
                          }`}
                        >
                          {me.isSittingOut ? 'Volver a jugar' : 'Descansar'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={requestLeave}
                        className={`btn btn-ruby flex-1 sm:flex-none px-4 ${btnH} text-sm`}
                      >
                        Salir
                      </button>
                      <button
                        type="button"
                        disabled={!me || me.chips <= 0 || Boolean(me.isSittingOut)}
                        onClick={() => {
                          soundFX.playClick();
                          socket?.emit('player_ready');
                        }}
                        className={`btn flex-[2] sm:flex-none sm:min-w-[200px] px-6 ${btnH} text-[15px] ${me?.isReady ? 'btn-ghost' : 'btn-gold'
                          }`}
                      >
                        {me?.isReady ? 'Cancelar · Listo ✓' : 'Estoy listo'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* My turn */}
              {inHand && isMyTurn && (
                <>
                  <div className="flex items-center gap-3 px-1">
                    <span className="text-[11px] font-extrabold uppercase tracking-[0.2em] gold-text shrink-0">Tu turno</span>
                    <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ease-linear ${secondsLeft !== null && secondsLeft <= 5
                            ? 'bg-ruby-500'
                            : secondsLeft !== null && secondsLeft <= 10
                              ? 'bg-amber-500'
                              : 'bg-gradient-to-r from-gold-500 to-gold-200'
                          }`}
                        style={{
                          width: `${secondsLeft !== null && tableState
                              ? Math.min(100, (secondsLeft * 1000 * 100) / Math.max(1000, tableState.turnDurationMs || 30000))
                              : 100
                            }%`,
                        }}
                      />
                    </div>
                    {secondsLeft !== null && (
                      <span className={`text-xs font-bold tabular shrink-0 ${secondsLeft <= 5 ? 'text-ruby-400' : 'text-stone-300'}`}>
                        {secondsLeft}s
                      </span>
                    )}
                  </div>
                  {narrativeBanner}
                  {canRaise && raiseOpen && (
                    <div className="rounded-2xl vip-inset p-3 space-y-2 animate-sheet-up">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Reducir apuesta"
                          onClick={() => setRaiseAmount((v) => clampRaise(v - bb))}
                          className="icon-btn !min-w-11 !min-h-11 shrink-0"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <div className="flex-1 text-center">
                          <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400 font-semibold">
                            {raiseAmount >= maxBet ? 'All-in' : 'Subir a'}
                          </p>
                          <p className={`${sideDock ? 'text-xl' : 'text-2xl'} font-extrabold gold-text tabular leading-tight`}>
                            {formatChips(raiseAmount)}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Aumentar apuesta"
                          onClick={() => setRaiseAmount((v) => clampRaise(v + bb))}
                          className="icon-btn !min-w-11 !min-h-11 shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="range"
                        min={minRaiseTarget}
                        max={maxBet}
                        step={1}
                        value={raiseAmount}
                        onChange={(e) => setRaiseAmount(Number(e.target.value))}
                        aria-label="Cantidad a subir"
                        className="vip-range"
                        style={{ '--fill': `${raisePct}%` } as React.CSSProperties}
                      />
                      <div className={`grid ${sideDock ? 'grid-cols-3' : 'grid-cols-5'} gap-1.5`}>
                        {presets.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              setRaiseAmount(p.value);
                            }}
                            className={`btn rounded-xl py-2.5 text-[11px] sm:text-xs ${raiseAmount === p.value ? 'btn-onyx text-gold-200' : 'btn-ghost'
                              }`}
                          >
                            {p.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setRaiseAmount(maxBet);
                          }}
                          className={`btn rounded-xl py-2.5 text-[11px] sm:text-xs ${raiseAmount === maxBet ? 'btn-gold' : 'btn-ghost text-gold-200'
                            }`}
                        >
                          All-in
                        </button>
                      </div>
                      {sideDock && (
                        <button type="button" onClick={() => setRaiseOpen(false)} className="btn btn-ghost w-full rounded-xl py-2 text-xs">
                          Cancelar
                        </button>
                      )}
                    </div>
                  )}

                  <div className={`grid ${sideDock ? 'grid-cols-1' : 'grid-cols-3'} gap-2`}>
                    <button type="button" onClick={() => emitAction('fold')} className={`btn btn-ruby ${btnH} flex-col !gap-0 ${sideDock && raiseOpen ? '!hidden' : ''}`}>
                      <span className="text-[15px]">Retirarse</span>
                      {isDesktop && <span className="text-[10px] opacity-60 font-semibold">F</span>}
                    </button>

                    {canCheck ? (
                      <button type="button" onClick={() => emitAction('check')} className={`btn btn-onyx ${btnH} flex-col !gap-0 ${sideDock && raiseOpen ? '!hidden' : ''}`}>
                        <span className="text-[15px]">Pasar</span>
                        {isDesktop && <span className="text-[10px] opacity-60 font-semibold">C</span>}
                      </button>
                    ) : (
                      <button type="button" onClick={() => emitAction('call')} className={`btn btn-felt ${btnH} flex-col !gap-0 ${sideDock && raiseOpen ? '!hidden' : ''}`}>
                        <span className="text-[15px]">{me && toCall >= me.chips ? 'All-in' : 'Igualar'}</span>
                        <span className="text-xs font-extrabold tabular opacity-90">
                          {formatChips(Math.min(me?.chips ?? 0, toCall))}
                        </span>
                      </button>
                    )}

                    {canRaise ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          if (!raiseOpen) setRaiseOpen(true);
                          else emitAction('raise', raiseAmount);
                        }}
                        className={`btn btn-gold ${btnH} flex-col !gap-0`}
                      >
                        <span className="text-[15px]">
                          {raiseOpen ? (raiseAmount >= maxBet ? '¡All-in!' : 'Confirmar') : highest > 0 ? 'Subir' : 'Apostar'}
                        </span>
                        {raiseOpen ? (
                          <span className="text-xs font-extrabold tabular opacity-80">{formatChips(raiseAmount)}</span>
                        ) : (
                          isDesktop && <span className="text-[10px] opacity-60 font-semibold">R</span>
                        )}
                      </button>
                    ) : (
                      <div className={`${btnH} rounded-2xl vip-inset flex items-center justify-center text-xs font-semibold text-stone-500`}>
                        Sin subida
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Someone else's turn */}
              {inHand && !isMyTurn && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 px-1 text-xs">
                    <span className="text-stone-300 truncate">
                      Turno de <strong className="text-gold-200">{turnPlayerName || '…'}</strong>
                      {secondsLeft !== null && <span className="text-stone-400 tabular ml-1.5">({secondsLeft}s)</span>}
                    </span>
                    {me && (
                      <span className="flex items-center gap-1.5 font-bold tabular text-gold-200 shrink-0">
                        <ChipIcon size={14} />
                        {formatChips(me.chips)}
                      </span>
                    )}
                  </div>
                  {narrativeBanner}

                  {amInHand ? (
                    <div className={`grid ${sideDock ? 'grid-cols-1' : 'grid-cols-3'} gap-2`}>
                      {(
                        [
                          { id: 'check_fold', label: canCheck ? 'Pasar/Retirar' : 'Retirarse' },
                          { id: 'check', label: canCheck ? 'Pasar' : `Igualar ${formatChips(toCall)}` },
                          { id: 'call_any', label: 'Igualar todo' },
                        ] as { id: Exclude<PreAction, null>; label: string }[]
                      ).map((opt) => {
                        const active = preAction === opt.id;
                        const disabled = opt.id === 'check' && !canCheck;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              soundFX.playClick();
                              setPreAction(active ? null : opt.id);
                            }}
                            aria-pressed={active}
                            className={`btn !gap-1.5 rounded-2xl ${isShort ? 'min-h-[40px]' : 'min-h-[46px]'} px-1.5 text-[11.5px] sm:text-[13px] leading-tight ${active ? 'btn-onyx text-gold-200 !shadow-[0_0_0_2px_#e9c76a_inset]' : 'btn-ghost text-stone-300'
                              }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${active ? 'bg-gold-300 border-gold-300 text-ink-950' : 'border-white/25'
                                }`}
                            >
                              {active && <Check className="w-3 h-3" strokeWidth={3} />}
                            </span>
                            <span className="text-left">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className={`${isShort ? 'min-h-[40px]' : 'min-h-[46px]'} rounded-2xl vip-inset flex items-center justify-center text-xs font-semibold text-stone-400`}>
                      {me?.isFolded
                        ? 'Te retiraste · espera la siguiente mano'
                        : me?.isAllIn
                          ? 'Estás all-in · ¡suerte!'
                          : 'Observando la mano'}
                    </div>
                  )}
                </div>
              )}

              {tableState?.stage === 'SHOWDOWN' && (
                <div className={`${btnH} flex flex-col items-center justify-center gap-0.5 text-center`}>
                  {winners.length > 0 && !(isPortrait && !isDesktop) && (
                    <p className="text-sm sm:text-base font-bold text-stone-50 truncate max-w-full">
                      <Trophy className="inline w-4 h-4 text-gold-300 -mt-0.5 mr-1.5" />
                      {winners.map((w, i) => (
                        <span key={w.playerId}>
                          {i > 0 && ' · '}
                          {w.playerId === myUserId ? 'Tú' : w.username}{' '}
                          <span className="gold-text tabular">+{formatChips(w.amountWon)}</span>
                          {w.handName && <span className="text-stone-300 font-semibold"> · {w.handName}</span>}
                        </span>
                      ))}
                    </p>
                  )}
                  <span className="flex items-center gap-2 text-xs font-semibold text-stone-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-gold-300 animate-pulse" />
                    Preparando la siguiente mano…
                  </span>
                </div>
              )}

              {!tableState && (
                <div className={`${btnH} flex items-center justify-center text-sm font-semibold text-stone-400`}>
                  Conectando con la mesa…
                </div>
              )}
            </div>
          </footer>
        </div>
      </div>

      {/* Chat: persistent side panel on desktop, drawer on mobile */}
      <RoomChat
        open={chatVisible}
        variant={isDesktop ? 'panel' : 'drawer'}
        messages={messages}
        myUserId={myUserId}
        onClose={() => setChatOpen(false)}
        onSendMessage={(text) => socket?.emit('chat_message', text)}
      />

      {/* Menu */}
      <Sheet open={menuOpen} title="Mesa privada" onClose={() => setMenuOpen(false)}>
        <div className="space-y-4">
          <div className="rounded-2xl vip-inset p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400 font-semibold">Código de mesa</p>
                <p className="font-display text-2xl font-bold tracking-[0.3em] gold-text">{lobbyId}</p>
              </div>
              {tier && tableState && (
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400 font-semibold">{tier.name}</p>
                  <p className="text-sm font-bold tabular text-stone-200">
                    {tableState.smallBlind}/{tableState.bigBlind}
                  </p>
                  <p className="text-[11px] text-stone-400 tabular">
                    {tableState.turnDurationMs > 0
                      ? `${Math.round(tableState.turnDurationMs / 1000)}s / turno`
                      : 'Sin límite de tiempo'}
                    {' · '}
                    {tableState.showWinProbability !== false ? 'Prob. activada' : 'Prob. desactivada'}
                  </p>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={handleCopyInvite} className="btn btn-ghost min-h-[46px] text-sm">
                {copied ? <Check className="w-4 h-4 text-felt-400" /> : <Copy className="w-4 h-4" />}
                {copied ? '¡Copiado!' : 'Copiar enlace'}
              </button>
              <button type="button" onClick={handleShare} className="btn btn-gold min-h-[46px] text-sm">
                <Share2 className="w-4 h-4" />
                Compartir
              </button>
            </div>
          </div>

          {tableState && (
            <div className="rounded-2xl vip-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400 font-semibold">
                  Estadísticas de la sesión
                </p>
                {tableState.blindIncreaseMinutes && (
                  <span className="text-[11px] font-semibold text-gold-300">
                    Nivel {tableState.blindLevel ?? 1} · c/{tableState.blindIncreaseMinutes}m
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-black/25 px-3 py-2">
                  <span className="text-stone-400 block text-[10px]">Manos jugadas</span>
                  <span className="font-bold text-stone-100 tabular">{tableState.handsPlayed ?? 0}</span>
                </div>
                <div className="rounded-xl bg-black/25 px-3 py-2">
                  <span className="text-stone-400 block text-[10px]">Mayor bote</span>
                  <span className="font-bold text-gold-200 tabular">{formatChips(tableState.biggestPot ?? 0)}</span>
                </div>
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto vip-scroll">
                {tableState.players.map((p) => {
                  const net = p.netChips ?? 0;
                  return (
                    <div key={p.id} className="flex items-center justify-between text-xs px-1 py-0.5">
                      <span className="text-stone-200 truncate">{p.username}</span>
                      <span className="flex items-center gap-2 tabular">
                        <span className="text-stone-400">{p.handsWon ?? 0}G</span>
                        <span className={net >= 0 ? 'text-felt-300 font-semibold' : 'text-ruby-400 font-semibold'}>
                          {net >= 0 ? `+${formatChips(net)}` : formatChips(net)}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <AudioSettingsPanel
            musicEnabled={musicEnabled}
            musicVolume={musicVolume}
            sfxMuted={sfxMuted}
            onToggleMusic={onToggleMusic}
            onChangeMusicVolume={onChangeMusicVolume}
            onToggleSfx={onToggleSfx}
          />

          {isDesktop && (
            <div className="rounded-2xl vip-inset p-3.5 text-xs text-stone-400 flex flex-wrap gap-x-4 gap-y-1.5">
              <span className="font-semibold text-stone-300">Atajos:</span>
              <span><kbd className="text-gold-200">F</kbd> retirarse</span>
              <span><kbd className="text-gold-200">C</kbd> pasar/igualar</span>
              <span><kbd className="text-gold-200">R</kbd> subir</span>
              <span><kbd className="text-gold-200">Enter</kbd> confirmar</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              requestLeave();
            }}
            className="btn btn-ruby w-full min-h-[50px] text-sm"
          >
            Abandonar la mesa
          </button>
        </div>
      </Sheet>

      {/* Showdown animated result overlay */}
      {showdownOpen && tableState && tableState.showdownResults && (
        <ShowdownOverlay
          communityCards={tableState.communityCards}
          showdownResults={tableState.showdownResults}
          players={tableState.players}
          myUserId={myUserId}
          onClose={() => setDismissedShowdownSeq(showdownSeq)}
        />
      )}

      {/* Victory screen when only 1 player has chips in a no-rebuy table */}
      {champion && !showdownOpen && (
        <Sheet open={true} title="¡Tenemos campeón!" onClose={onLeave} maxWidth="sm:max-w-sm">
          <div className="flex flex-col items-center text-center space-y-4 py-2">
            <div className="w-14 h-14 rounded-2xl bg-gold-400/15 border border-gold-400/35 flex items-center justify-center">
              <Trophy className="w-7 h-7 text-gold-300" />
            </div>
            <div className="flex flex-col items-center gap-2">
              <PlayerAvatarBadge
                username={champion.username}
                avatarColor={champion.avatarColor}
                avatarIcon={champion.avatarIcon}
                size="lg"
              />
              <h3 className="font-display text-xl font-bold text-gold-100">{champion.username}</h3>
              <p className="text-xs text-stone-400">
                {champion.id === myUserId ? '¡Ganaste todas las fichas de la mesa!' : 'Ganó todas las fichas de la mesa'}
              </p>
            </div>
            <div className="w-full rounded-2xl vip-inset px-4 py-3 flex items-center justify-center gap-2">
              <ChipIcon size={18} />
              <span className="font-display text-lg font-bold text-gold-200 tabular">
                {formatChips(champion.chips)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onLeave();
              }}
              className="btn btn-gold w-full min-h-[50px] text-sm"
            >
              Volver al lobby
            </button>
          </div>
        </Sheet>
      )}

      {/* Leave confirmation */}
      <Sheet open={leaveConfirmOpen} title="¿Abandonar la mano?" onClose={() => setLeaveConfirmOpen(false)} maxWidth="sm:max-w-sm">
        <p className="text-sm text-stone-300 mb-5">
          Estás jugando una mano. Si sales ahora tus cartas se retiran y perderás lo apostado en esta ronda.
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => setLeaveConfirmOpen(false)} className="btn btn-ghost min-h-[50px] text-sm">
            Seguir jugando
          </button>
          <button
            type="button"
            onClick={() => {
              setLeaveConfirmOpen(false);
              onLeave();
            }}
            className="btn btn-ruby min-h-[50px] text-sm"
          >
            Salir
          </button>
        </div>
      </Sheet>

      {/* Invite / QR code sheet */}
      <Sheet open={inviteOpen} title={`Mesa ${lobbyId}`} onClose={() => setInviteOpen(false)} maxWidth="sm:max-w-sm">
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="p-3.5 rounded-2xl bg-white shadow-lg">
            <QRCodeSVG value={inviteUrl} size={180} level="M" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-stone-400">Código de sala</p>
            <p className="font-mono text-2xl font-bold tracking-[0.2em] text-gold-200 mt-0.5">{lobbyId}</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 w-full">
            <button type="button" onClick={handleCopyInvite} className="btn btn-onyx min-h-[46px] text-sm">
              {copied ? <Check className="w-4 h-4 text-felt-300" /> : <Link2 className="w-4 h-4 text-gold-300" />}
              {copied ? 'Enlace copiado' : 'Copiar enlace'}
            </button>
            <button type="button" onClick={handleCopyCode} className="btn btn-onyx min-h-[46px] text-sm">
              {copiedCode ? <Check className="w-4 h-4 text-felt-300" /> : <Copy className="w-4 h-4 text-gold-300" />}
              {copiedCode ? 'Código copiado' : 'Copiar código'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setInviteOpen(false);
            }}
            className="btn btn-gold w-full min-h-[48px] text-sm"
          >
            Ir a la mesa
          </button>
        </div>
      </Sheet>
    </div>
  );
};
