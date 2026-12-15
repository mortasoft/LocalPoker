import React, { useEffect, useMemo, useState } from 'react';
import { Socket } from 'socket.io-client';
import {
  Check,
  Coins,
  Copy,
  DoorOpen,
  MessageCircle,
  Smile,
  Trophy,
} from 'lucide-react';
import { ChatMessage, TABLE_REACTIONS, TableState } from '../types';
import { PhaserTableCanvas } from '../game/PhaserTableCanvas';
import { AudioControls } from './AudioControls';
import { FloatingReactions } from './FloatingReactions';
import { RoomChat } from './RoomChat';
import { soundFX } from '../utils/sound';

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
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [raiseAmount, setRaiseAmount] = useState(40);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (chatOpen) {
      setUnreadCount(0);
    }
  }, [chatOpen]);

  useEffect(() => {
    if (!chatOpen && messages.length > 0) {
      setUnreadCount((c) => c + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  useEffect(() => {
    const deadline = tableState?.turnDeadline;
    if (
      !deadline ||
      !tableState ||
      tableState.stage === 'WAITING' ||
      tableState.stage === 'SHOWDOWN'
    ) {
      setSecondsLeft(null);
      return;
    }

    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [tableState]);

  const me = useMemo(
    () => tableState?.players.find((p) => p.id === myUserId) ?? null,
    [tableState, myUserId]
  );

  const isMyTurn = useMemo(() => {
    if (!tableState || tableState.currentTurn < 0) return false;
    if (tableState.stage === 'WAITING' || tableState.stage === 'SHOWDOWN') return false;
    return tableState.players[tableState.currentTurn]?.id === myUserId;
  }, [tableState, myUserId]);

  const maxBet = me ? me.chips + me.currentBet : 0;
  const minRaiseTarget = tableState
    ? Math.min(maxBet, Math.max(tableState.minRaise, tableState.currentHighestBet + 1))
    : 20;

  useEffect(() => {
    setRaiseAmount(minRaiseTarget);
    if (!isMyTurn) {
      setRaiseOpen(false);
    }
  }, [minRaiseTarget, isMyTurn]);

  const toCall =
    tableState && me ? Math.max(0, tableState.currentHighestBet - me.currentBet) : 0;
  const canCheck = toCall === 0;
  const canRaise = Boolean(me && maxBet > (tableState?.currentHighestBet ?? 0));

  const readyCount = tableState?.players.filter((p) => p.isReady && p.isActive).length ?? 0;
  const activeCount = tableState?.players.filter((p) => p.isActive).length ?? 0;

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}/?room=${encodeURIComponent(lobbyId)}`;
    try {
      await navigator.clipboard.writeText(url);
      soundFX.playClick();
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
      window.prompt('Comparte este enlace:', url);
    }
  };

  const emitAction = (action: 'fold' | 'check' | 'call' | 'raise', amount?: number) => {
    if (!socket) return;
    socket.emit('game_action', amount !== undefined ? { action, amount } : { action });
    setRaiseOpen(false);
  };

  const turnPlayerName =
    tableState && tableState.currentTurn >= 0
      ? tableState.players[tableState.currentTurn]?.username
      : null;

  return (
    <div className="h-[100dvh] w-full overflow-hidden relative flex flex-col bg-[#060b10]">
      {/* Top Bar */}
      <header className="shrink-0 z-30 px-3 py-2 bg-[#0b1220]/90 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              connected ? 'bg-emerald-400' : 'bg-rose-500 animate-pulse'
            }`}
            title={connected ? 'Conectado' : 'Reconectando'}
          />
          <span className="font-extrabold text-sm text-amber-300 truncate">{lobbyId}</span>
          {tableState && (
            <span className="hidden sm:inline text-xs text-slate-300">
              Ciegas {tableState.smallBlind}/{tableState.bigBlind}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopyInvite}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden xs:inline">{copied ? '¡Copiado!' : 'Invitar'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <AudioControls
            musicEnabled={musicEnabled}
            musicVolume={musicVolume}
            sfxMuted={sfxMuted}
            compact
            onToggleMusic={onToggleMusic}
            onChangeMusicVolume={onChangeMusicVolume}
            onToggleSfx={onToggleSfx}
          />

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setReactionsOpen((v) => !v);
              }}
              aria-label="Reacciones"
              className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 cursor-pointer"
            >
              <Smile className="w-4 h-4" />
            </button>
            {reactionsOpen && (
              <div className="absolute right-0 top-full mt-2 z-50 p-2 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl grid grid-cols-4 gap-1.5 w-44 animate-pop-in">
                {TABLE_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      socket?.emit('table_reaction', emoji);
                      setReactionsOpen(false);
                    }}
                    className="p-2 rounded-xl hover:bg-slate-800 text-xl flex items-center justify-center cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setChatOpen(true);
            }}
            aria-label="Abrir chat"
            className="relative p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-[10px] font-bold text-slate-950 flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onLeave();
            }}
            aria-label="Salir de la mesa"
            className="px-2.5 py-2 min-h-[38px] rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-700/50 text-rose-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <DoorOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      {/* Center Phaser Table + Overlays */}
      <main className="flex-1 relative min-h-0">
        <PhaserTableCanvas tableState={tableState} myUserId={myUserId} />
        <FloatingReactions socket={socket} />

        {/* Showdown Banner */}
        {tableState?.stage === 'SHOWDOWN' && tableState.showdownResults && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-md animate-pop-in">
            <div className="rounded-2xl bg-[#09121e]/95 border border-amber-400/50 px-4 py-3 shadow-2xl text-center space-y-1">
              <div className="flex items-center justify-center gap-1.5 text-amber-300 font-extrabold text-xs uppercase tracking-wider">
                <Trophy className="w-4 h-4" />
                <span>Resultado de la mano</span>
              </div>
              {tableState.showdownResults.winners.map((w) => (
                <p key={w.playerId} className="text-sm font-bold text-slate-50">
                  {w.username} gana{' '}
                  <span className="text-emerald-400">
                    {w.amountWon.toLocaleString('es-MX')}
                  </span>{' '}
                  · <span className="text-amber-200">{w.handName}</span>
                </p>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Touch Action Dock */}
      <footer className="shrink-0 z-30 bg-[#0b1220]/95 border-t border-slate-800 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto space-y-2">
          {tableState?.stage === 'WAITING' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-200 font-semibold">
                Listos: <span className="text-emerald-400 font-bold">{readyCount}/{activeCount}</span>
                {activeCount < 2 && (
                  <span className="text-slate-300 ml-2">· Esperando más jugadores…</span>
                )}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                {me && me.chips <= 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playChipBet();
                      socket?.emit('player_rebuy');
                    }}
                    className="flex-1 sm:flex-none min-h-[46px] px-4 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Coins className="w-4 h-4" />
                    <span>Recargar 10,000</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!me || me.chips <= 0}
                  onClick={() => {
                    soundFX.playClick();
                    socket?.emit('player_ready');
                  }}
                  className={`flex-1 sm:flex-none min-h-[46px] px-6 rounded-2xl font-bold text-sm transition-colors cursor-pointer disabled:opacity-50 ${
                    me?.isReady
                      ? 'bg-rose-700 hover:bg-rose-600 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {me?.isReady ? 'Cancelar Listo' : 'Estoy Listo'}
                </button>
              </div>
            </div>
          )}

          {tableState && tableState.stage !== 'WAITING' && tableState.stage !== 'SHOWDOWN' && (
            <>
              {isMyTurn && canRaise && raiseOpen && (
                <div className="rounded-2xl bg-[#0f172a] border border-slate-700 p-3 space-y-2.5 animate-pop-in">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-200">Subir apuesta a:</span>
                    <span className="text-amber-300 text-sm">
                      {raiseAmount.toLocaleString('es-MX')} fichas
                    </span>
                  </div>
                  <input
                    type="range"
                    min={minRaiseTarget}
                    max={maxBet}
                    step={1}
                    value={raiseAmount}
                    onChange={(e) => setRaiseAmount(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRaiseAmount(minRaiseTarget)}
                      className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
                    >
                      Mín
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRaiseAmount(
                          Math.min(
                            maxBet,
                            Math.max(
                              minRaiseTarget,
                              tableState.currentHighestBet + Math.floor(tableState.pot / 2)
                            )
                          )
                        )
                      }
                      className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
                    >
                      ½ Bote
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRaiseAmount(
                          Math.min(
                            maxBet,
                            Math.max(minRaiseTarget, tableState.currentHighestBet + tableState.pot)
                          )
                        )
                      }
                      className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
                    >
                      Bote
                    </button>
                    <button
                      type="button"
                      onClick={() => setRaiseAmount(maxBet)}
                      className="py-2 rounded-xl bg-amber-600/30 border border-amber-400/50 hover:bg-amber-600/40 text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      All-In
                    </button>
                  </div>
                </div>
              )}

              {isMyTurn ? (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => emitAction('fold')}
                    className="min-h-[48px] rounded-2xl bg-rose-700 hover:bg-rose-600 text-white font-bold text-sm cursor-pointer"
                  >
                    Retirarse
                  </button>

                  {canCheck ? (
                    <button
                      type="button"
                      onClick={() => emitAction('check')}
                      className="min-h-[48px] rounded-2xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm cursor-pointer"
                    >
                      Pasar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => emitAction('call')}
                      className="min-h-[48px] rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm cursor-pointer"
                    >
                      Igualar {Math.min(me?.chips ?? 0, toCall).toLocaleString('es-MX')}
                    </button>
                  )}

                  {canRaise ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!raiseOpen) {
                          setRaiseOpen(true);
                        } else {
                          emitAction('raise', raiseAmount);
                        }
                      }}
                      className="min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
                    >
                      {raiseOpen
                        ? raiseAmount === maxBet
                          ? 'All-In!'
                          : `Subir ${raiseAmount}`
                        : 'Subir'}
                    </button>
                  ) : (
                    <div className="min-h-[48px] rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-xs font-semibold text-slate-400">
                      Sin subida
                    </div>
                  )}
                </div>
              ) : (
                <div className="min-h-[46px] flex items-center justify-between px-2 text-xs font-semibold text-slate-200">
                  <span>
                    Turno de{' '}
                    <strong className="text-amber-300">{turnPlayerName || '…'}</strong>
                    {secondsLeft !== null && (
                      <span className="text-slate-300 ml-1.5">({secondsLeft}s)</span>
                    )}
                  </span>
                  {me && (
                    <span className="text-emerald-400 font-bold">
                      Tus fichas: {me.chips.toLocaleString('es-MX')}
                    </span>
                  )}
                </div>
              )}
            </>
          )}

          {tableState?.stage === 'SHOWDOWN' && (
            <div className="min-h-[46px] flex items-center justify-center text-xs font-semibold text-slate-200">
              Preparando siguiente mano…
            </div>
          )}
        </div>
      </footer>

      <RoomChat
        open={chatOpen}
        messages={messages}
        myUserId={myUserId}
        onClose={() => setChatOpen(false)}
        onSendMessage={(text) => socket?.emit('chat_message', text)}
      />
    </div>
  );
};
