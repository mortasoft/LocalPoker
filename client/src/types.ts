export type GameStage =
  | 'WAITING'
  | 'PRE_FLOP'
  | 'FLOP'
  | 'TURN'
  | 'RIVER'
  | 'SHOWDOWN';

export interface AuthUser {
  id: string;
  username: string;
  chips: number;
  isGuest?: boolean;
  avatarColor?: string;
  avatarIcon?: string;
}

export interface LobbySummary {
  id: string;
  playerCount: number;
  maxPlayers: number;
  smallBlind: number;
  bigBlind: number;
  startingChips?: number;
  turnTimerSeconds?: number | null;
  showWinProbability?: boolean;
  allowRebuy?: boolean;
  maxRebuys?: number | null;
  blindIncreaseMinutes?: number | null;
  isPrivate?: boolean;
  stage: GameStage;
}

export interface PlayerState {
  id: string;
  username: string;
  avatarColor?: string;
  avatarIcon?: string;
  chips: number;
  currentBet: number;
  totalRoundBet: number;
  isFolded: boolean;
  isAllIn: boolean;
  isReady: boolean;
  isActive: boolean;
  isSittingOut?: boolean;
  lastAction: string | null;
  rebuysRemaining?: number | null;
  handsWon?: number;
  netChips?: number;
  cards: string[];
}

export interface ShowdownWinner {
  playerId: string;
  username: string;
  handName: string;
  cards: string[];
  amountWon: number;
}

export interface ShowdownResults {
  winners: ShowdownWinner[];
  allPlayerHands: {
    playerId: string;
    username: string;
    handName: string;
    cards: string[];
    isFolded: boolean;
  }[];
}

export interface TableLastEvent {
  seq: number;
  type: 'deal' | 'stage' | 'action' | 'showdown' | 'reset';
  actorId?: string;
  action?: string;
  amount?: number;
  stage?: GameStage;
}

export interface LastActionSummary {
  actorId: string;
  username: string;
  action: string;
  amount?: number;
}

export interface TableState {
  id: string;
  smallBlind: number;
  bigBlind: number;
  startingChips?: number;
  showWinProbability?: boolean;
  allowRebuy?: boolean;
  maxRebuys?: number | null;
  blindIncreaseMinutes?: number | null;
  nextBlindIncreaseAt?: number | null;
  blindLevel?: number;
  handsPlayed?: number;
  biggestPot?: number;
  spectatorCount?: number;
  isPrivate?: boolean;
  stage: GameStage;
  communityCards: string[];
  pot: number;
  currentHighestBet: number;
  minRaise: number;
  dealerIndex: number;
  sbIndex: number;
  bbIndex: number;
  currentTurn: number;
  nextTurn?: number;
  turnDeadline: number | null;
  turnDurationMs: number;
  lastEvent: TableLastEvent | null;
  lastActionSummary?: LastActionSummary | null;
  showdownResults: ShowdownResults | null;
  players: PlayerState[];
}

export type DealerEventKind = 'deal' | 'stage' | 'action' | 'showdown';

export interface DealerMessageMeta {
  kind: DealerEventKind;
  action?: string;
  actor?: string;
  amount?: number;
  stage?: GameStage;
  communityCards?: string[];
  pot?: number;
  winners?: { name: string; amountWon: number; handName: string }[];
  blindsInfo?: string;
}

export interface ChatMessage {
  id?: string;
  senderId?: string;
  sender: string;
  avatarColor?: string;
  avatarIcon?: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
  systemMeta?: DealerMessageMeta;
}

export interface TableReaction {
  id: string;
  playerId: string;
  username: string;
  avatarColor: string;
  emoji: string;
  timestamp: number;
}

export const AVATAR_COLORS = [
  '#10b981', // Esmeralda
  '#2563eb', // Zafiro
  '#7c3aed', // Amatista
  '#c3922c', // Oro
  '#be123c', // Rubí
  '#db2777', // Rosa
  '#0d9488', // Turquesa
  '#475569', // Ónix
] as const;

export const AVATAR_ICONS = ['', '♠️', '♥️', '♦️', '♣️', '👑', '💎', '🎩', '🦁', '🐯', '🦅', '🦊'] as const;

export const TABLE_REACTIONS = ['🔥', '👏', '😂', '😱', '💎', '🃏', '💰', '😎'] as const;

export const QUICK_CHAT_MESSAGES = [
  '¡Buena mano!',
  '¡All-In!',
  'Buen bluff 👀',
  '¡Suerte a todos!',
  '¿Listos?',
  'Nice call 👏',
] as const;
