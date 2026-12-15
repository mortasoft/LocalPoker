import React, { useState } from 'react';
import { Crown, LogIn, Sparkles, UserPlus, X } from 'lucide-react';
import { AVATAR_COLORS, AVATAR_ICONS } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { AudioControls } from './AudioControls';
import { BrandMark } from './ui/BrandMark';
import { ChipIcon } from './ui/ChipIcon';
import { soundFX } from '../utils/sound';

interface HomeScreenProps {
  inviteRoomCode: string;
  loading: boolean;
  error: string | null;
  avatarColor: string;
  avatarIcon: string;
  initialNickname: string;
  onChangeAvatar: (color: string, icon: string) => void;
  onDismissInvite: () => void;
  onGuestEnter: (username: string) => void;
  onAccountLogin: (username: string, password: string) => void;
  onAccountRegister: (username: string, password: string) => void;
  musicEnabled: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  onToggleMusic: () => void;
  onChangeMusicVolume: (v: number) => void;
  onToggleSfx: () => void;
}

type Mode = 'guest' | 'login' | 'register';

const MODES: { id: Mode; label: string }[] = [
  { id: 'guest', label: 'Acceso rápido' },
  { id: 'login', label: 'Iniciar sesión' },
  { id: 'register', label: 'Registrarse' },
];

const PlayingCard: React.FC<{ rank: string; suit: string; red?: boolean; className?: string }> = ({
  rank,
  suit,
  red,
  className = '',
}) => (
  <div
    className={`absolute w-[104px] h-[148px] sm:w-[124px] sm:h-[176px] rounded-2xl bg-gradient-to-br from-white to-stone-200 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.85)] border border-white/60 ${className}`}
  >
    <div className={`absolute top-2.5 left-3 leading-none font-display font-bold ${red ? 'text-ruby-600' : 'text-ink-900'}`}>
      <div className="text-2xl sm:text-3xl">{rank}</div>
      <div className="text-xl sm:text-2xl -mt-0.5">{suit}</div>
    </div>
    <div
      className={`absolute inset-0 flex items-center justify-center text-6xl sm:text-7xl ${red ? 'text-ruby-600' : 'text-ink-900'}`}
    >
      {suit}
    </div>
  </div>
);

const HeroCards: React.FC = () => (
  <div className="relative w-[230px] h-[170px] sm:w-[280px] sm:h-[210px] mx-auto" aria-hidden="true">
    <div className="absolute inset-x-6 bottom-0 h-10 rounded-full bg-gold-400/25 blur-2xl" />
    <PlayingCard rank="A" suit="♠" className="left-4 top-4 -rotate-[14deg]" />
    <PlayingCard rank="A" suit="♥" red className="right-4 top-4 rotate-[12deg]" />
    <div className="absolute left-1/2 -translate-x-1/2 bottom-1 flex -space-x-3">
      <ChipIcon size={40} color="#a8263c" />
      <ChipIcon size={40} color="#111018" />
      <ChipIcon size={40} color="#d9ad45" />
    </div>
  </div>
);

export const HomeScreen: React.FC<HomeScreenProps> = ({
  inviteRoomCode,
  loading,
  error,
  avatarColor,
  avatarIcon,
  initialNickname,
  onChangeAvatar,
  onDismissInvite,
  onGuestEnter,
  onAccountLogin,
  onAccountRegister,
  musicEnabled,
  musicVolume,
  sfxMuted,
  onToggleMusic,
  onChangeMusicVolume,
  onToggleSfx,
}) => {
  const [mode, setMode] = useState<Mode>('guest');
  const [username, setUsername] = useState(initialNickname);
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanName = username.trim();

    if (mode === 'guest') {
      if (cleanName.length < 2) {
        soundFX.playError();
        setLocalError('Escribe un apodo de al menos 2 caracteres.');
        return;
      }
      soundFX.playClick();
      onGuestEnter(cleanName);
      return;
    }

    if (cleanName.length < 3) {
      soundFX.playError();
      setLocalError('El usuario debe tener al menos 3 caracteres.');
      return;
    }
    if (password.length < 6) {
      soundFX.playError();
      setLocalError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    soundFX.playClick();
    if (mode === 'login') {
      onAccountLogin(cleanName, password);
    } else {
      onAccountRegister(cleanName, password);
    }
  };

  const displayError = localError || error;
  const modeIndex = MODES.findIndex((m) => m.id === mode);

  const submitLabel = loading
    ? 'Conectando…'
    : inviteRoomCode
      ? `Entrar a la mesa ${inviteRoomCode}`
      : mode === 'guest'
        ? 'Entrar al salón'
        : mode === 'login'
          ? 'Iniciar sesión'
          : 'Registrarse';

  return (
    <div className="min-h-[100dvh] w-full vip-bg relative overflow-x-hidden">
      <div className="vip-pattern" />

      <div className="relative min-h-[100dvh] max-w-6xl mx-auto px-4 sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col">
        {/* Top bar */}
        <header className="flex items-center justify-between py-2 lg:py-4">
          <div className="lg:invisible">
            <BrandMark size="sm" />
          </div>
          <AudioControls
            musicEnabled={musicEnabled}
            musicVolume={musicVolume}
            sfxMuted={sfxMuted}
            onToggleMusic={onToggleMusic}
            onChangeMusicVolume={onChangeMusicVolume}
            onToggleSfx={onToggleSfx}
          />
        </header>

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-6 lg:gap-14 items-center py-4">
          {/* Hero */}
          <section className="min-w-0 text-center lg:text-left space-y-6 lg:space-y-8">
            <div className="hidden lg:block">
              <BrandMark size="lg" />
            </div>
            <HeroCards />
            <div className="space-y-3">
              <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold leading-tight text-stone-50">
                La mesa más exclusiva
                <br className="hidden sm:block" /> <span className="gold-text-shimmer">de tu red</span>
              </h1>
              <p className="text-sm sm:text-base text-stone-400 max-w-md mx-auto lg:mx-0">
                Texas Hold&apos;em multijugador en tiempo real. Invita a tus amigos con un código y juega
                desde el móvil, la tablet o el ordenador.
              </p>
            </div>

          </section>

          {/* Access card */}
          <section className="min-w-0 w-full max-w-md mx-auto lg:mx-0 lg:justify-self-end space-y-3">
            {inviteRoomCode && (
              <div className="rounded-2xl vip-panel-gold px-4 py-3.5 flex items-center gap-3 animate-pop-in">
                <span className="w-10 h-10 rounded-xl bg-gold-400/15 flex items-center justify-center text-gold-300 shrink-0">
                  <Crown className="w-5 h-5" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-gold-300/80 font-semibold">
                    Invitación privada
                  </p>
                  <p className="text-sm font-bold text-stone-50 truncate">
                    Mesa <span className="font-display tracking-widest text-gold-200">{inviteRoomCode}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismissInvite}
                  aria-label="Descartar invitación"
                  className="icon-btn !min-w-9 !min-h-9"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="vip-panel-gold rounded-[28px] p-5 sm:p-7 space-y-5">
              {/* Segmented tabs */}
              <div className="relative grid grid-cols-3 p-1 rounded-2xl vip-inset">
                <span
                  className="absolute top-1 bottom-1 rounded-xl btn-gold transition-transform duration-300 ease-out"
                  style={{
                    width: 'calc((100% - 0.5rem) / 3)',
                    transform: `translateX(calc(${modeIndex} * 100%))`,
                    left: '0.25rem',
                  }}
                />
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setMode(m.id);
                      setLocalError(null);
                    }}
                    className={`relative z-10 py-2.5 rounded-xl text-[12px] sm:text-xs font-bold transition-colors cursor-pointer ${mode === m.id ? 'text-ink-950' : 'text-stone-300 hover:text-white'
                      }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Avatar */}
              <div className="flex items-center gap-4">
                <PlayerAvatarBadge
                  username={username || 'P'}
                  avatarColor={avatarColor}
                  avatarIcon={avatarIcon}
                  size="lg"
                />
                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex flex-wrap gap-2.5">
                    {AVATAR_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onChangeAvatar(color, avatarIcon);
                        }}
                        aria-label={`Color ${color}`}
                        aria-pressed={avatarColor === color}
                        className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${avatarColor === color
                            ? 'ring-2 ring-gold-300 ring-offset-2 ring-offset-ink-900 scale-110'
                            : 'opacity-75 hover:opacity-100'
                          }`}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1.5">
                {AVATAR_ICONS.map((icon) => (
                  <button
                    key={icon || 'initial'}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onChangeAvatar(avatarColor, icon);
                    }}
                    aria-pressed={avatarIcon === icon}
                    className={`h-10 w-full rounded-xl text-base font-bold flex items-center justify-center cursor-pointer transition-colors ${avatarIcon === icon
                        ? 'bg-gold-400/15 border border-gold-300/70 text-gold-100'
                        : 'vip-inset text-stone-300 hover:border-gold-400/30'
                      }`}
                  >
                    {icon || <span className="font-display text-sm">Aa</span>}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="home-username"
                    className="block text-[11px] uppercase tracking-[0.16em] font-semibold text-stone-400 mb-1.5"
                  >
                    {mode === 'guest' ? 'Apodo en la mesa' : 'Usuario'}
                  </label>
                  <input
                    id="home-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={24}
                    autoComplete="username"
                    autoCapitalize="off"
                    placeholder={mode === 'guest' ? 'Ej: ElTigre' : 'Ej: Alice_99'}
                    className="vip-input"
                  />
                </div>

                {mode !== 'guest' && (
                  <div className="animate-fade-in">
                    <label
                      htmlFor="home-password"
                      className="block text-[11px] uppercase tracking-[0.16em] font-semibold text-stone-400 mb-1.5"
                    >
                      Contraseña
                    </label>
                    <input
                      id="home-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      maxLength={128}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder="Mínimo 6 caracteres"
                      className="vip-input"
                    />
                  </div>
                )}

                {displayError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-ruby-700/25 border border-ruby-500/40 px-3.5 py-2.5 text-xs font-semibold text-ruby-400"
                  >
                    {displayError}
                  </div>
                )}

                <button type="submit" disabled={loading} className="btn btn-gold w-full min-h-[54px] text-[15px]">
                  {mode === 'guest' && <Sparkles className="w-4 h-4" />}
                  {mode === 'login' && <LogIn className="w-4 h-4" />}
                  {mode === 'register' && <UserPlus className="w-4 h-4" />}
                  <span>{submitLabel}</span>
                </button>
              </form>

              <div className="gold-divider" />

              <p className="flex items-center justify-center gap-2 text-xs text-stone-400 text-center">
                <ChipIcon size={14} />
                {mode === 'guest'
                  ? 'Sin contraseña · Recibes 10,000 fichas de bienvenida'
                  : mode === 'login'
                    ? '¿Olvidaste tu contraseña? Pide al administrador que la restablezca.'
                    : 'Tu saldo de fichas se guarda en el servidor'}
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
