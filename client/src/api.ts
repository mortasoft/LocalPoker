import { AuthUser, LobbySummary } from './types';

const TOKEN_KEY = 'mortapoker_token';
const ACTIVE_LOBBY_KEY = 'mortapoker_active_lobby';
const AVATAR_COLOR_KEY = 'mortapoker_avatar_color';
const AVATAR_ICON_KEY = 'mortapoker_avatar_icon';
const NICKNAME_KEY = 'mortapoker_nickname';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getStoredActiveLobby(): string | null {
  return sessionStorage.getItem(ACTIVE_LOBBY_KEY);
}

export function saveStoredActiveLobby(lobbyId: string | null): void {
  if (lobbyId) {
    sessionStorage.setItem(ACTIVE_LOBBY_KEY, lobbyId);
  } else {
    sessionStorage.removeItem(ACTIVE_LOBBY_KEY);
  }
}

export function getSavedAvatar(): { color: string; icon: string; nickname: string } {
  return {
    color: localStorage.getItem(AVATAR_COLOR_KEY) || '#10b981',
    icon: localStorage.getItem(AVATAR_ICON_KEY) || '',
    nickname: localStorage.getItem(NICKNAME_KEY) || '',
  };
}

export function saveAvatarPrefs(color: string, icon: string, nickname?: string): void {
  localStorage.setItem(AVATAR_COLOR_KEY, color);
  localStorage.setItem(AVATAR_ICON_KEY, icon);
  if (nickname !== undefined) {
    localStorage.setItem(NICKNAME_KEY, nickname);
  }
}

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data as T;
}

export interface AuthResponse {
  message: string;
  token: string;
  user: AuthUser;
}

export async function guestLogin(
  username: string,
  avatarColor: string,
  avatarIcon: string
): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/api/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, avatarColor, avatarIcon }),
  });
}

export async function login(username: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function register(username: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function getMe(token: string): Promise<AuthUser> {
  return requestJson<AuthUser>('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function listLobbies(token: string): Promise<LobbySummary[]> {
  return requestJson<LobbySummary[]>('/api/lobbies', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createLobby(
  token: string,
  smallBlind: number,
  bigBlind: number,
  turnTimerSeconds: number | null = null,
  showWinProbability: boolean = true,
  startingChips: number = 10000,
  allowRebuy: boolean = true,
  isPrivate: boolean = false,
  maxRebuys: number | null = null,
  blindIncreaseMinutes: number | null = null
): Promise<{ lobby: LobbySummary }> {
  return requestJson<{ lobby: LobbySummary }>('/api/lobbies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      smallBlind,
      bigBlind,
      turnTimerSeconds,
      showWinProbability,
      startingChips,
      allowRebuy,
      maxRebuys,
      blindIncreaseMinutes,
      isPrivate,
    }),
  });
}
