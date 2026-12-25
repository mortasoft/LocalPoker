import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import {
  createLobby,
  getMe,
  getSavedAvatar,
  getStoredActiveLobby,
  getStoredToken,
  guestLogin,
  listLobbies,
  login,
  register,
  saveAvatarPrefs,
  saveStoredActiveLobby,
  saveStoredToken,
} from './api';
import { connectPokerSocket, disconnectPokerSocket } from './socket';
import { AuthUser, ChatMessage, LobbySummary, TableState } from './types';
import { HomeScreen } from './components/HomeScreen';
import { LobbyBrowserScreen } from './components/LobbyBrowserScreen';
const GameRoomScreen = React.lazy(() =>
  import('./components/GameRoomScreen').then((m) => ({ default: m.GameRoomScreen }))
);
import { soundFX } from './utils/sound';
import { loungeMusic } from './utils/music';
import { buildDealerEntries } from './utils/tableNarrator';
import { BrandCrest } from './components/ui/BrandMark';

function readInitialTargetRoom(): string {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = (params.get('room') || '').trim().toUpperCase();
  if (fromUrl) return fromUrl;
  return (getStoredActiveLobby() || '').trim().toUpperCase();
}

export const App: React.FC = () => {
  const savedAvatar = getSavedAvatar();

  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(() => Boolean(getStoredToken()));
  const [avatarColor, setAvatarColor] = useState(savedAvatar.color);
  const [avatarIcon, setAvatarIcon] = useState(savedAvatar.icon);
  const [pendingRoom, setPendingRoom] = useState<string>(() => readInitialTargetRoom());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lobbies, setLobbies] = useState<LobbySummary[]>([]);
  const [activeLobbyId, setActiveLobbyId] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [tableState, setTableState] = useState<TableState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const lastLoggedEventSeqRef = useRef<number>(0);
  const userIdRef = useRef<string>('');
  userIdRef.current = user?.id || '';

  // Audio state
  const [musicEnabled, setMusicEnabled] = useState(() => loungeMusic.isEnabled());
  const [musicVolume, setMusicVolume] = useState(() => loungeMusic.getVolume());
  const [sfxMuted, setSfxMuted] = useState(() => soundFX.isMuted());

  useEffect(() => {
    loungeMusic.setTrack(activeLobbyId ? 'game' : 'menu');
  }, [activeLobbyId]);

  const refreshLobbies = useCallback(async (authToken: string) => {
    try {
      const list = await listLobbies(authToken);
      setLobbies(list);
    } catch (err: any) {
      setError(err.message || 'No se pudieron cargar las salas.');
    }
  }, []);

  // Restore session on mount
  useEffect(() => {
    if (!token || user) {
      setRestoringSession(false);
      return;
    }
    let cancelled = false;
    setRestoringSession(true);
    setLoading(true);
    getMe(token)
      .then((me) => {
        if (cancelled) return;
        setUser(me);
        if (me.avatarColor) setAvatarColor(me.avatarColor);
        if (me.avatarIcon !== undefined) setAvatarIcon(me.avatarIcon);
        void refreshLobbies(token);
      })
      .catch(() => {
        if (cancelled) return;
        saveStoredToken(null);
        saveStoredActiveLobby(null);
        setToken(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRestoringSession(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, user, refreshLobbies]);

  const joinRoomBySocket = useCallback(
    (authToken: string, lobbyId: string) => {
      const normalizedLobbyId = lobbyId.trim().toUpperCase();
      setError(null);
      setMessages([]);
      setTableState(null);
      lastLoggedEventSeqRef.current = 0;
      setActiveLobbyId(normalizedLobbyId);
      saveStoredActiveLobby(normalizedLobbyId);
      window.history.replaceState({}, '', `/?room=${encodeURIComponent(normalizedLobbyId)}`);

      const sock = connectPokerSocket(authToken);
      setSocket(sock);

      sock.on('connect', () => {
        setConnected(true);
        sock.emit('join_lobby', {
          lobbyId: normalizedLobbyId,
          avatarColor,
          avatarIcon,
        });
      });

      sock.on('disconnect', () => {
        setConnected(false);
      });

      sock.on('connect_error', (err) => {
        setConnected(false);
        setError(err.message || 'Error de conexión con la mesa.');
      });

      sock.on('error_message', (msg: string) => {
        soundFX.playError();
        setError(msg);
        if (msg === 'La sala no existe.' || msg === 'La sala está llena.') {
          saveStoredActiveLobby(null);
          window.history.replaceState({}, '', window.location.pathname);
          disconnectPokerSocket();
          setSocket(null);
          setConnected(false);
          setActiveLobbyId(null);
          setTableState(null);
        }
      });

      sock.on('table_update', (state: TableState) => {
        setTableState(state);
        if (state.lastEvent && state.lastEvent.seq !== lastLoggedEventSeqRef.current) {
          lastLoggedEventSeqRef.current = state.lastEvent.seq;
          const myId = userIdRef.current;
          const entries = buildDealerEntries(state, myId);
          if (entries.length > 0) {
            const now = Date.now();
            const seq = state.lastEvent.seq;
            setMessages((prev) => [
              ...prev,
              ...entries.map((entry, i) => ({
                ...entry,
                id: `dealer-${seq}-${i}-${now}`,
                timestamp: now,
              })),
            ].slice(-100));
          }
        }
      });

      sock.on('chat_message', (msg: ChatMessage) => {
        setMessages((prev) => [...prev.slice(-79), msg]);
      });
    },
    [avatarColor, avatarIcon]
  );

  // Auto-join invited/persisted room once authenticated
  useEffect(() => {
    if (token && user && pendingRoom && !activeLobbyId) {
      const target = pendingRoom;
      setPendingRoom('');
      joinRoomBySocket(token, target);
    }
  }, [token, user, pendingRoom, activeLobbyId, joinRoomBySocket]);

  // Cleanup socket on unmount
  useEffect(() => {
    return () => {
      disconnectPokerSocket();
    };
  }, []);

  const handleAuthSuccess = (authToken: string, authUser: AuthUser) => {
    saveStoredToken(authToken);
    saveAvatarPrefs(avatarColor, avatarIcon, authUser.username);
    setToken(authToken);
    setUser(authUser);
    setError(null);
    void refreshLobbies(authToken);
  };

  const handleGuestEnter = async (username: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await guestLogin(username, avatarColor, avatarIcon);
      handleAuthSuccess(res.token, res.user);
    } catch (err: any) {
      soundFX.playError();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAccountLogin = async (username: string, password: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await login(username, password);
      handleAuthSuccess(res.token, res.user);
    } catch (err: any) {
      soundFX.playError();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAccountRegister = async (username: string, password: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await register(username, password);
      handleAuthSuccess(res.token, res.user);
    } catch (err: any) {
      soundFX.playError();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateLobby = async (
    sb: number,
    bb: number,
    turnTimerSeconds: number | null,
    showWinProbability: boolean,
    startingChips: number,
    allowRebuy: boolean,
    isPrivate: boolean,
    maxRebuys: number | null,
    blindIncreaseMinutes: number | null
  ) => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await createLobby(
        token,
        sb,
        bb,
        turnTimerSeconds,
        showWinProbability,
        startingChips,
        allowRebuy,
        isPrivate,
        maxRebuys,
        blindIncreaseMinutes
      );
      joinRoomBySocket(token, res.lobby.id);
    } catch (err: any) {
      soundFX.playError();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveRoom = () => {
    if (socket) {
      socket.emit('leave_lobby');
      disconnectPokerSocket();
    }
    saveStoredActiveLobby(null);
    window.history.replaceState({}, '', window.location.pathname);
    setSocket(null);
    setConnected(false);
    setActiveLobbyId(null);
    setTableState(null);
    setMessages([]);
    if (token) {
      void getMe(token)
        .then((me) => setUser(me))
        .catch(() => {});
      void refreshLobbies(token);
    }
  };

  const handleLogout = () => {
    handleLeaveRoom();
    saveStoredToken(null);
    setToken(null);
    setUser(null);
  };

  const toggleMusic = () => {
    const next = !musicEnabled;
    loungeMusic.setEnabled(next);
    setMusicEnabled(next);
  };

  const changeMusicVolume = (v: number) => {
    loungeMusic.setVolume(v);
    setMusicVolume(v);
  };

  const toggleSfx = () => {
    const next = !sfxMuted;
    soundFX.setMuted(next);
    setSfxMuted(next);
  };

  if (restoringSession) {
    return (
      <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center gap-5 vip-bg">
        <BrandCrest size={72} />
        <div className="flex items-center gap-2.5 text-sm font-semibold text-gold-200/80 tracking-wide">
          <span className="w-4 h-4 rounded-full border-2 border-gold-300/30 border-t-gold-300 animate-spin" />
          Abriendo el salón VIP…
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <HomeScreen
        inviteRoomCode={pendingRoom}
        loading={loading}
        error={error}
        avatarColor={avatarColor}
        avatarIcon={avatarIcon}
        initialNickname={savedAvatar.nickname}
        onChangeAvatar={(color, icon) => {
          setAvatarColor(color);
          setAvatarIcon(icon);
          saveAvatarPrefs(color, icon);
        }}
        onDismissInvite={() => {
          setPendingRoom('');
          saveStoredActiveLobby(null);
          window.history.replaceState({}, '', window.location.pathname);
        }}
        onGuestEnter={handleGuestEnter}
        onAccountLogin={handleAccountLogin}
        onAccountRegister={handleAccountRegister}
        musicEnabled={musicEnabled}
        musicVolume={musicVolume}
        sfxMuted={sfxMuted}
        onToggleMusic={toggleMusic}
        onChangeMusicVolume={changeMusicVolume}
        onToggleSfx={toggleSfx}
      />
    );
  }

  if (activeLobbyId) {
    return (
      <>
        <GameRoomScreen
          lobbyId={activeLobbyId}
          myUserId={user.id}
          socket={socket}
          connected={connected}
          tableState={tableState}
          messages={messages}
          onLeave={handleLeaveRoom}
          musicEnabled={musicEnabled}
          musicVolume={musicVolume}
          sfxMuted={sfxMuted}
          onToggleMusic={toggleMusic}
          onChangeMusicVolume={changeMusicVolume}
          onToggleSfx={toggleSfx}
        />
        {error && (
          <div
            role="alert"
            onClick={() => setError(null)}
            className="fixed top-[calc(env(safe-area-inset-top)+4rem)] left-1/2 -translate-x-1/2 z-[70] max-w-[90vw] rounded-2xl bg-ruby-700/95 border border-ruby-500/60 px-4 py-2.5 text-sm font-bold text-white shadow-2xl cursor-pointer animate-pop-in backdrop-blur"
          >
            {error}
          </div>
        )}
      </>
    );
  }

  return (
    <LobbyBrowserScreen
      user={user}
      avatarColor={avatarColor}
      avatarIcon={avatarIcon}
      lobbies={lobbies}
      loading={loading}
      error={error}
      onRefresh={() => token && void refreshLobbies(token)}
      onCreateLobby={handleCreateLobby}
      onJoinLobby={(id) => token && joinRoomBySocket(token, id)}
      onLogout={handleLogout}
      musicEnabled={musicEnabled}
      musicVolume={musicVolume}
      sfxMuted={sfxMuted}
      onToggleMusic={toggleMusic}
      onChangeMusicVolume={changeMusicVolume}
      onToggleSfx={toggleSfx}
    />
  );
};
