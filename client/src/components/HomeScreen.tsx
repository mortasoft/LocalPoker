import React, { useState } from 'react';
import { Crown, LogIn, Sparkles, UserPlus, X } from 'lucide-react';
import { AVATAR_COLORS, AVATAR_ICONS } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { AudioControls } from './AudioControls';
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
  const [mode, setMode] = useState<'guest' | 'login' | 'register'>('guest');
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

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 sm:p-6 bg-[#060b10]">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-50">
                LocalPoker VIP
              </h1>
              <p className="text-xs text-slate-300">Texas Hold&apos;em Multijugador</p>
            </div>
          </div>

          <AudioControls
            musicEnabled={musicEnabled}
            musicVolume={musicVolume}
            sfxMuted={sfxMuted}
            compact
            onToggleMusic={onToggleMusic}
            onChangeMusicVolume={onChangeMusicVolume}
            onToggleSfx={onToggleSfx}
          />
        </div>

        {inviteRoomCode && (
          <div className="rounded-2xl bg-emerald-950/70 border border-emerald-500/40 px-4 py-3 flex items-center justify-between gap-3 animate-pop-in">
            <div>
              <p className="text-xs font-bold text-emerald-200">
                Invitación a sala {inviteRoomCode}
              </p>
              <p className="text-[11px] text-emerald-100">
                Ingresa tu apodo o inicia sesión para unirte directo.
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissInvite}
              aria-label="Descartar invitación"
              className="p-1.5 rounded-lg bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="rounded-3xl bg-[#0f172a] border border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5">
          {/* Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#090e1a] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setMode('guest');
                setLocalError(null);
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'guest'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Juego Rápido
            </button>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setMode('login');
                setLocalError(null);
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setMode('register');
                setLocalError(null);
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Crear Cuenta
            </button>
          </div>

          {/* Avatar preview & picker */}
          <div className="flex items-center gap-4 p-3 rounded-2xl bg-[#090e1a] border border-slate-800">
            <PlayerAvatarBadge
              username={username || 'P'}
              avatarColor={avatarColor}
              avatarIcon={avatarIcon}
              size="lg"
            />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onChangeAvatar(color, avatarIcon);
                    }}
                    aria-label={`Color ${color}`}
                    className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                      avatarColor === color
                        ? 'border-white scale-110'
                        : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {AVATAR_ICONS.map((icon) => (
                  <button
                    key={icon || 'initial'}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onChangeAvatar(avatarColor, icon);
                    }}
                    className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center border cursor-pointer ${
                      avatarIcon === icon
                        ? 'bg-slate-700 border-emerald-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {icon || 'Aa'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="home-username"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                {mode === 'guest' ? 'Tu apodo en la mesa' : 'Nombre de usuario'}
              </label>
              <input
                id="home-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={24}
                autoComplete="username"
                placeholder={mode === 'guest' ? 'Ej: ElTigre' : 'Ej: Alice_99'}
                className="w-full rounded-xl bg-[#090e1a] border border-slate-700 px-3.5 py-3 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {mode !== 'guest' && (
              <div>
                <label
                  htmlFor="home-password"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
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
                  className="w-full rounded-xl bg-[#090e1a] border border-slate-700 px-3.5 py-3 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-950/80 border border-rose-500/40 px-3.5 py-2.5 text-xs font-semibold text-rose-100"
              >
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
            >
              {mode === 'guest' && <Sparkles className="w-4 h-4" />}
              {mode === 'login' && <LogIn className="w-4 h-4" />}
              {mode === 'register' && <UserPlus className="w-4 h-4" />}
              <span>
                {loading
                  ? 'Conectando...'
                  : inviteRoomCode
                    ? `Entrar a sala ${inviteRoomCode}`
                    : mode === 'guest'
                      ? 'Entrar a jugar (10,000 fichas)'
                      : mode === 'login'
                        ? 'Iniciar sesión'
                        : 'Crear cuenta y jugar'}
              </span>
            </button>
          </form>

          <p className="text-[11px] text-slate-300 text-center">
            {mode === 'guest'
              ? 'Sin contraseñas: entra al instante con 10,000 fichas.'
              : 'Tu saldo de fichas se guarda automáticamente en el servidor.'}
          </p>
        </div>
      </div>
    </div>
  );
};
