import React, { useState } from 'react';
import { ArrowRight, LogOut, Plus, RefreshCw, Users } from 'lucide-react';
import { AuthUser, LobbySummary } from '../types';
import { PlayerAvatarBadge } from './PlayerAvatarBadge';
import { AudioControls } from './AudioControls';
import { soundFX } from '../utils/sound';

interface LobbyBrowserScreenProps {
  user: AuthUser;
  avatarColor: string;
  avatarIcon: string;
  lobbies: LobbySummary[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onCreateLobby: (smallBlind: number, bigBlind: number) => void;
  onJoinLobby: (lobbyId: string) => void;
  onLogout: () => void;
  musicEnabled: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  onToggleMusic: () => void;
  onChangeMusicVolume: (v: number) => void;
  onToggleSfx: () => void;
}

const BLIND_PRESETS = [
  { label: '10 / 20', sb: 10, bb: 20 },
  { label: '25 / 50', sb: 25, bb: 50 },
  { label: '50 / 100', sb: 50, bb: 100 },
  { label: '100 / 200', sb: 100, bb: 200 },
];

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
  const [selectedPreset, setSelectedPreset] = useState(0);

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    soundFX.playClick();
    onJoinLobby(clean);
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#060b10] p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header */}
        <header className="rounded-3xl bg-[#0f172a] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PlayerAvatarBadge
              username={user.username}
              avatarColor={avatarColor}
              avatarIcon={avatarIcon}
              size="md"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-base text-slate-50">{user.username}</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 border border-slate-700 text-slate-200">
                  {user.isGuest ? 'Invitado' : 'Cuenta'}
                </span>
              </div>
              <p className="text-xs font-bold text-emerald-400">
                {user.chips.toLocaleString('es-MX')} fichas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AudioControls
              musicEnabled={musicEnabled}
              musicVolume={musicVolume}
              sfxMuted={sfxMuted}
              compact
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
              className="px-3 py-2 min-h-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-950/80 border border-rose-500/40 px-4 py-3 text-xs font-semibold text-rose-100"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Crear sala */}
          <section className="rounded-3xl bg-[#0f172a] border border-slate-800 p-5 space-y-4">
            <h2 className="font-bold text-base text-slate-100">Crear nueva mesa</h2>
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">
                Ciegas (SB / BB)
              </span>
              <div className="grid grid-cols-2 gap-2">
                {BLIND_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setSelectedPreset(idx);
                    }}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      selectedPreset === idx
                        ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                        : 'bg-[#090e1a] border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                soundFX.playClick();
                const p = BLIND_PRESETS[selectedPreset];
                onCreateLobby(p.sb, p.bb);
              }}
              className="w-full min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Crear sala y entrar</span>
            </button>
          </section>

          {/* Unirse por código */}
          <section className="rounded-3xl bg-[#0f172a] border border-slate-800 p-5 space-y-4">
            <h2 className="font-bold text-base text-slate-100">Unirse con código</h2>
            <form onSubmit={handleJoinCode} className="space-y-3">
              <div>
                <label
                  htmlFor="join-code-input"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Código de sala (ej. A8F2K)
                </label>
                <input
                  id="join-code-input"
                  type="text"
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="A8F2K"
                  maxLength={5}
                  className="w-full rounded-xl bg-[#090e1a] border border-slate-700 px-3.5 py-3 text-sm font-bold tracking-wider text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !joinCode.trim()}
                className="w-full min-h-[46px] rounded-2xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Entrar a la mesa</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </section>
        </div>

        {/* Lista de salas activas */}
        <section className="rounded-3xl bg-[#0f172a] border border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <span>Salas activas</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onRefresh();
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>

          {lobbies.length === 0 ? (
            <div className="rounded-2xl bg-[#090e1a] border border-slate-800 py-8 px-4 text-center">
              <p className="text-sm text-slate-300">No hay salas activas en este momento.</p>
              <p className="text-xs text-slate-400 mt-1">
                Crea una mesa arriba y comparte el enlace de invitación.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {lobbies.map((lobby) => (
                <div
                  key={lobby.id}
                  className="rounded-2xl bg-[#090e1a] border border-slate-800 p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-amber-300">{lobby.id}</span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] font-bold text-slate-200">
                        {lobby.stage === 'WAITING' ? 'Abierta' : 'En juego'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      Ciegas {lobby.smallBlind}/{lobby.bigBlind} · {lobby.playerCount}/
                      {lobby.maxPlayers} jugadores
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onJoinLobby(lobby.id);
                    }}
                    className="px-3.5 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Unirse
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
