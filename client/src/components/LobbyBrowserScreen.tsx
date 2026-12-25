import React, { useState } from 'react';
import { ArrowRight, Clock, Hash, Lock, LogOut, Plus, RefreshCw, Spade, TrendingUp, Users } from 'lucide-react';
import { AuthUser, LobbySummary } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { AudioControls } from './AudioControls';
import { BrandMark } from './ui/BrandMark';
import { ChipIcon } from './ui/ChipIcon';
import { soundFX } from '../utils/sound';
import { STAKE_TIERS, formatChips, formatChipsCompact, tierForBlinds } from '../utils/format';

interface LobbyBrowserScreenProps {
  user: AuthUser;
  avatarColor: string;
  avatarIcon: string;
  lobbies: LobbySummary[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onCreateLobby: (
    smallBlind: number,
    bigBlind: number,
    turnTimerSeconds: number | null,
    showWinProbability: boolean,
    startingChips: number,
    allowRebuy: boolean,
    isPrivate: boolean,
    maxRebuys: number | null,
    blindIncreaseMinutes: number | null
  ) => void;
  onJoinLobby: (lobbyId: string) => void;
  onLogout: () => void;
  musicEnabled: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  onToggleMusic: () => void;
  onChangeMusicVolume: (v: number) => void;
  onToggleSfx: () => void;
}

const SectionTitle: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({
  children,
  right,
}) => (
  <div className="flex items-center justify-between gap-3 mb-3.5">
    <h2 className="font-display text-sm sm:text-base tracking-[0.14em] uppercase text-gold-100">
      {children}
    </h2>
    {right}
  </div>
);

const SeatDots: React.FC<{ count: number; max: number }> = ({ count, max }) => (
  <div className="flex gap-1" aria-hidden="true">
    {Array.from({ length: max }).map((_, i) => (
      <span
        key={i}
        className={`w-1.5 h-1.5 rounded-full ${i < count ? 'bg-gold-300 shadow-[0_0_6px_rgba(233,199,106,0.8)]' : 'bg-white/12'}`}
      />
    ))}
  </div>
);

export const LobbyBrowserScreen: React.FC<LobbyBrowserScreenProps> = ({
  user,
  avatarColor,
  avatarIcon,
  lobbies,
  loading,
  error,
  onRefresh,
  onCreateLobby,
  onJoinLobby,
  onLogout,
  musicEnabled,
  musicVolume,
  sfxMuted,
  onToggleMusic,
  onChangeMusicVolume,
  onToggleSfx,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [selectedTier, setSelectedTier] = useState(0);
  const [startingChips, setStartingChips] = useState(10000);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [turnSeconds, setTurnSeconds] = useState(30);
  const [showWinProbability, setShowWinProbability] = useState(true);
  const [allowRebuy, setAllowRebuy] = useState(false);
  const [maxRebuys, setMaxRebuys] = useState<number | null>(1);
  const [blindIncreaseMinutes, setBlindIncreaseMinutes] = useState<number | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    soundFX.playClick();
    onJoinLobby(clean);
  };

  const tier = STAKE_TIERS[selectedTier];

  return (
    <div className="min-h-[100dvh] w-full vip-bg relative">
      <div className="vip-pattern" />

      {/* Sticky header */}
      <header className="sticky top-0 z-30 vip-glass border-x-0 border-t-0 pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandMark size="sm" subtitle="Salón principal" />
          <div className="flex items-center gap-2">
            <AudioControls
              musicEnabled={musicEnabled}
              musicVolume={musicVolume}
              sfxMuted={sfxMuted}
              onToggleMusic={onToggleMusic}
              onChangeMusicVolume={onChangeMusicVolume}
              onToggleSfx={onToggleSfx}
            />
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onLogout();
              }}
              aria-label="Cerrar sesión"
              className="icon-btn"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <main className="relative max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-[max(2rem,env(safe-area-inset-bottom))] space-y-5 sm:space-y-6">
        {/* Profile card */}
        <section className="vip-panel-gold rounded-[28px] p-4 sm:p-6 flex items-center gap-4 overflow-hidden">
          <div
            className="absolute -right-10 -top-16 w-56 h-56 rounded-full opacity-20 blur-3xl pointer-events-none"
            style={{ background: avatarColor }}
          />
          <PlayerAvatarBadge
            username={user.username}
            avatarColor={avatarColor}
            avatarIcon={avatarIcon}
            size="lg"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display font-bold text-lg sm:text-2xl text-stone-50 truncate">
                {user.username}
              </h1>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                  user.isGuest
                    ? 'border-white/15 text-stone-300 bg-white/5'
                    : 'border-gold-400/50 text-gold-200 bg-gold-400/10'
                }`}
              >
                {user.isGuest ? 'Invitado' : 'Miembro'}
              </span>
            </div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-stone-400 mt-1">Saldo disponible</p>
            <div className="flex items-center gap-2 mt-0.5">
              <ChipIcon size={22} />
              <span className="text-2xl sm:text-3xl font-extrabold tabular gold-text">
                {formatChips(user.chips)}
              </span>
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-ruby-700/25 border border-ruby-500/40 px-4 py-3 text-sm font-semibold text-ruby-400 animate-pop-in"
          >
            {error}
          </div>
        )}

        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-5 sm:gap-6 items-start">
          {/* Left column: create + join */}
          <div className="space-y-5 sm:space-y-6">
            <section className="vip-panel rounded-[28px] p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <SectionTitle>Abrir mesa privada</SectionTitle>
                <span className="text-[11px] font-semibold text-stone-400 flex items-center gap-1 mb-3">
                  <Users className="w-3.5 h-3.5 text-gold-300" />
                  Máx. 8 jugadores
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {STAKE_TIERS.map((t, idx) => {
                  const active = idx === selectedTier;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setSelectedTier(idx);
                        if (startingChips < t.bb) {
                          setStartingChips(Math.max(100, t.bb * 10));
                        }
                      }}
                      aria-pressed={active}
                      className={`relative text-left rounded-2xl p-3.5 cursor-pointer transition-all overflow-hidden ${
                        active
                          ? 'bg-white/[0.06] ring-2 ring-gold-300 shadow-[0_10px_30px_-12px_rgba(217,173,69,0.6)]'
                          : 'vip-inset hover:bg-white/[0.04]'
                      }`}
                    >
                      <span
                        className="block w-8 h-8 rounded-full mb-2.5 shadow-lg border border-white/30"
                        style={{ background: t.gradient }}
                      />
                      <span className="block font-display text-sm font-bold tracking-wider" style={{ color: t.accent }}>
                        {t.name}
                      </span>
                      <span className="block text-xs text-stone-400 tabular mt-0.5">
                        Ciegas {t.sb}/{t.bb}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Saldo inicial por jugador */}
              <div className="mt-4 pt-4 border-t border-white/8 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                    <ChipIcon size={14} />
                    Saldo inicial (todos)
                  </span>
                  <span className="text-xs font-bold tabular text-gold-200">
                    {formatChips(startingChips)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1000, 5000, 10000, 25000].map((preset) => {
                    const minAllowed = Math.max(100, tier.bb);
                    const disabled = preset < minAllowed;
                    const active = startingChips === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          soundFX.playClick();
                          setStartingChips(preset);
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold tabular cursor-pointer transition-colors ${
                          active
                            ? 'bg-gold-400/20 border border-gold-300/70 text-gold-100'
                            : 'vip-inset text-stone-300 hover:border-gold-400/30'
                        }`}
                      >
                        {formatChipsCompact(preset)}
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={Math.max(100, tier.bb)}
                    max={10000000}
                    step={tier.bb}
                    aria-label="Saldo inicial por jugador"
                    value={startingChips}
                    onChange={(e) => setStartingChips(Math.max(0, Number(e.target.value) || 0))}
                    className="vip-input !w-24 shrink-0 !py-1.5 !px-2.5 text-xs text-center font-bold tabular"
                  />
                </div>
              </div>

              {/* Tiempo por turno */}
              <div className="mt-3 pt-3 border-t border-white/8 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-gold-300" />
                    Tiempo por turno
                  </span>
                  <div className="inline-flex p-0.5 rounded-xl vip-inset">
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setTimerEnabled(false);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        !timerEnabled ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      Sin límite
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setTimerEnabled(true);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        timerEnabled ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      Con tiempo
                    </button>
                  </div>
                </div>

                {timerEnabled && (
                  <div className="flex items-center gap-1.5 animate-fade-in">
                    {[15, 30, 45, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setTurnSeconds(sec);
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold tabular cursor-pointer transition-colors ${
                          turnSeconds === sec
                            ? 'bg-gold-400/20 border border-gold-300/70 text-gold-100'
                            : 'vip-inset text-stone-300 hover:border-gold-400/30'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                    <div className="relative w-20 shrink-0">
                      <input
                        type="number"
                        min={5}
                        max={300}
                        aria-label="Segundos por turno"
                        value={turnSeconds}
                        onChange={(e) => setTurnSeconds(Number(e.target.value) || 5)}
                        className="vip-input !py-1.5 !px-2.5 !pr-6 text-xs text-center font-bold tabular"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-stone-400 pointer-events-none">
                        s
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Probabilidad de victoria */}
              <div className="mt-3 pt-3 border-t border-white/8 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-gold-300" />
                  Probabilidad de victoria
                </span>
                <div className="inline-flex p-0.5 rounded-xl vip-inset">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setShowWinProbability(true);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      showWinProbability ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Activada
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setShowWinProbability(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      !showWinProbability ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Desactivada
                  </button>
                </div>
              </div>

              {/* Recargar fichas */}
              <div className="mt-3 pt-3 border-t border-white/8 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-gold-300" />
                    Recargar fichas
                  </span>
                  <div className="inline-flex p-0.5 rounded-xl vip-inset">
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setAllowRebuy(true);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        allowRebuy ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      Permitida
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setAllowRebuy(false);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        !allowRebuy ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      No permitida
                    </button>
                  </div>
                </div>

                {allowRebuy && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-stone-400">Límite por jugador</span>
                    <div className="inline-flex p-0.5 rounded-xl vip-inset">
                      {[1, 2, 3, 5, null].map((limit) => {
                        const active = maxRebuys === limit;
                        return (
                          <button
                            key={String(limit)}
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              setMaxRebuys(limit);
                            }}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              active ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                            }`}
                          >
                            {limit === null ? '∞' : limit}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Visibilidad de la mesa */}
              <div className="mt-3 pt-3 border-t border-white/8 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-gold-300" />
                  Visibilidad
                </span>
                <div className="inline-flex p-0.5 rounded-xl vip-inset">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setIsPrivate(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      !isPrivate ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Pública
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setIsPrivate(true);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      isPrivate ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Privada
                  </button>
                </div>
              </div>

              {/* Modo Torneo (ciegas progresivas) */}
              <div className="mt-3 pt-3 border-t border-white/8 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-gold-300" />
                  Subir ciegas
                </span>
                <div className="inline-flex p-0.5 rounded-xl vip-inset">
                  {[null, 5, 10, 15].map((mins) => {
                    const active = blindIncreaseMinutes === mins;
                    return (
                      <button
                        key={String(mins)}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setBlindIncreaseMinutes(mins);
                        }}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          active ? 'btn-gold text-ink-950' : 'text-stone-300 hover:text-white'
                        }`}
                      >
                        {mins === null ? 'No' : `${mins}m`}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  soundFX.playClick();
                  const clampedSeconds = Math.min(300, Math.max(5, Math.round(turnSeconds || 30)));
                  const minChips = Math.max(100, tier.bb);
                  const clampedChips = Math.min(10_000_000, Math.max(minChips, Math.round(startingChips || 10000)));
                  onCreateLobby(
                    tier.sb,
                    tier.bb,
                    timerEnabled ? clampedSeconds : null,
                    showWinProbability,
                    clampedChips,
                    allowRebuy,
                    isPrivate,
                    allowRebuy ? maxRebuys : null,
                    blindIncreaseMinutes
                  );
                }}
                className="btn btn-gold w-full min-h-[54px] mt-4 text-[15px]"
              >
                <Plus className="w-5 h-5" />
                <span>Abrir mesa {tier.name}</span>
              </button>
            </section>

            <section className="vip-panel rounded-[28px] p-4 sm:p-6">
              <SectionTitle>Entrar con código</SectionTitle>
              <form onSubmit={handleJoinCode} className="flex gap-2.5">
                <div className="relative flex-1">
                  <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gold-400/70 pointer-events-none" />
                  <input
                    id="join-code-input"
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    aria-label="Código de sala"
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="A8F2K"
                    maxLength={5}
                    className="vip-input !pl-10 font-display font-bold !text-lg tracking-[0.35em] uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || !joinCode.trim()}
                  aria-label="Entrar a la mesa"
                  className="btn btn-onyx px-5 min-h-[52px]"
                >
                  <span className="hidden sm:inline">Entrar</span>
                  <ArrowRight className="w-5 h-5 text-gold-300" />
                </button>
              </form>
            </section>
          </div>

          {/* Right column: active tables */}
          <section className="vip-panel rounded-[28px] p-4 sm:p-6">
            <SectionTitle
              right={
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onRefresh();
                  }}
                  className="btn btn-ghost px-3 py-2 text-xs rounded-xl"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              }
            >
              Mesas en vivo
            </SectionTitle>

            {lobbies.length === 0 ? (
              <div className="rounded-2xl vip-inset py-12 px-6 text-center">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-gold-400/10 border border-gold-400/25 flex items-center justify-center text-gold-300 mb-3">
                  <Spade className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-stone-200">No hay mesas abiertas ahora</p>
                <p className="text-xs text-stone-400 mt-1.5 max-w-xs mx-auto">
                  Abre una mesa privada y comparte el enlace de invitación con tus amigos.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {lobbies.map((lobby) => {
                  const t = tierForBlinds(lobby.bigBlind);
                  const full = lobby.playerCount >= lobby.maxPlayers;
                  const live = lobby.stage !== 'WAITING';
                  return (
                    <li
                      key={lobby.id}
                      className="rounded-2xl vip-inset p-3 sm:p-3.5 flex items-center gap-3 hover:border-gold-400/25 transition-colors"
                    >
                      <span
                        className="w-11 h-11 rounded-full shrink-0 border border-white/25 shadow-lg flex items-center justify-center"
                        style={{ background: t.gradient }}
                      >
                        <span className="w-7 h-7 rounded-full bg-ink-950/70 flex items-center justify-center text-[10px] font-bold tabular" style={{ color: t.accent }}>
                          {formatChipsCompact(lobby.bigBlind)}
                        </span>
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold tracking-[0.2em] text-stone-50">{lobby.id}</span>
                          <span
                            className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider ${
                              live ? 'bg-ruby-600/25 text-ruby-400' : 'bg-felt-500/20 text-felt-400'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-ruby-400 animate-pulse' : 'bg-felt-400'}`} />
                            {live ? 'En juego' : 'Abierta'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 mt-1.5 text-[11px] text-stone-400 flex-wrap">
                          <span className="tabular" style={{ color: t.accent }}>
                            {t.name} · {lobby.smallBlind}/{lobby.bigBlind}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Users className="w-3 h-3" />
                            <span className="tabular">
                              {lobby.playerCount}/{lobby.maxPlayers}
                            </span>
                          </span>
                          <span className="flex items-center gap-1 tabular text-gold-200/90">
                            <ChipIcon size={12} />
                            {formatChipsCompact(lobby.startingChips ?? 10000)}
                          </span>
                          <span className="flex items-center gap-1 tabular text-stone-300">
                            <Clock className="w-3 h-3 text-gold-300/80" />
                            {lobby.turnTimerSeconds ? `${lobby.turnTimerSeconds}s` : 'Sin límite'}
                          </span>
                          {lobby.showWinProbability !== false && (
                            <span className="flex items-center gap-1 text-felt-300">
                              <TrendingUp className="w-3 h-3" />
                              Prob. %
                            </span>
                          )}
                          {lobby.allowRebuy === false && (
                            <span className="flex items-center gap-1 text-amber-300/90">
                              Sin recargas
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 sm:hidden">
                          <SeatDots count={lobby.playerCount} max={lobby.maxPlayers} />
                        </div>
                      </div>
                      <div className="hidden sm:block">
                        <SeatDots count={lobby.playerCount} max={lobby.maxPlayers} />
                      </div>
                      <button
                        type="button"
                        disabled={full}
                        onClick={() => {
                          soundFX.playClick();
                          onJoinLobby(lobby.id);
                        }}
                        className="btn btn-felt px-4 min-h-[44px] text-sm shrink-0"
                      >
                        {full ? 'Llena' : 'Sentarse'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
