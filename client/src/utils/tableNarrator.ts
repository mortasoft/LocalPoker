import { ChatMessage, GameStage, LastActionSummary, TableState } from '../types';
import { formatChips } from './format';

export interface TableNarration {
  headline: string;
  detail: string | null;
  nextLabel: string | null;
  isMyTurn: boolean;
  dealerLogText: string | null;
}

const NEXT_STAGE_NAME: Record<GameStage, string> = {
  WAITING: 'Pre-Flop',
  PRE_FLOP: 'Flop',
  FLOP: 'Turn',
  TURN: 'River',
  RIVER: 'Showdown',
  SHOWDOWN: 'Siguiente mano',
};

const STAGE_DISPLAY: Record<GameStage, string> = {
  WAITING: 'En espera',
  PRE_FLOP: 'Pre-Flop',
  FLOP: 'Flop',
  TURN: 'Turn',
  RIVER: 'River',
  SHOWDOWN: 'Showdown',
};

function displayName(id: string, username: string, myUserId: string): string {
  return id === myUserId ? 'Tú' : username;
}

function describeAction(summary: LastActionSummary, myUserId: string): string {
  const who = displayName(summary.actorId, summary.username, myUserId);
  const amt = summary.amount !== undefined ? formatChips(summary.amount) : '';

  switch (summary.action) {
    case 'FOLD':
      return `${who} se retiró`;
    case 'CHECK':
      return `${who} pasó`;
    case 'CALL':
      return amt ? `${who} igualó ${amt}` : `${who} igualó`;
    case 'RAISE':
      return amt ? `${who} subió a ${amt}` : `${who} subió`;
    case 'ALL-IN':
      return amt ? `${who} fue All-In (${amt})` : `${who} fue All-In`;
    default:
      return `${who}: ${summary.action}`;
  }
}

function buildDealerLog(state: TableState, myUserId: string): string | null {
  const ev = state.lastEvent;
  if (!ev) return null;

  if (ev.type === 'deal') {
    const sbPlayer = state.sbIndex >= 0 ? state.players[state.sbIndex] : null;
    const bbPlayer = state.bbIndex >= 0 ? state.players[state.bbIndex] : null;
    const blindsText =
      sbPlayer && bbPlayer
        ? ` (${displayName(sbPlayer.id, sbPlayer.username, myUserId)} SB ${state.smallBlind}, ${displayName(bbPlayer.id, bbPlayer.username, myUserId)} BB ${state.bigBlind})`
        : '';
    return `Nueva mano repartida${blindsText}`;
  }

  if (ev.type === 'stage' && ev.stage) {
    const prevAct = state.lastActionSummary
      ? `${describeAction(state.lastActionSummary, myUserId)} · `
      : '';
    return `${prevAct}Se repartió el ${STAGE_DISPLAY[ev.stage]}`;
  }

  if (ev.type === 'action' && state.lastActionSummary) {
    return describeAction(state.lastActionSummary, myUserId);
  }

  if (ev.type === 'showdown' && state.showdownResults?.winners.length) {
    const w = state.showdownResults.winners[0];
    const who = displayName(w.playerId, w.username, myUserId);
    if (state.showdownResults.winners.length > 1) {
      return `Bote dividido (${state.showdownResults.winners.length} ganadores)`;
    }
    return `${who} ganó ${formatChips(w.amountWon)} (${w.handName})`;
  }

  return null;
}

export function buildDealerEntries(
  state: TableState,
  myUserId: string
): Omit<ChatMessage, 'id' | 'timestamp'>[] {
  const ev = state.lastEvent;
  if (!ev) return [];

  if (ev.type === 'deal') {
    const sbPlayer = state.sbIndex >= 0 ? state.players[state.sbIndex] : null;
    const bbPlayer = state.bbIndex >= 0 ? state.players[state.bbIndex] : null;
    const blindsInfo =
      sbPlayer && bbPlayer
        ? `SB ${displayName(sbPlayer.id, sbPlayer.username, myUserId)} ${formatChips(state.smallBlind)} · BB ${displayName(bbPlayer.id, bbPlayer.username, myUserId)} ${formatChips(state.bigBlind)}`
        : undefined;
    return [
      {
        sender: 'Crupier',
        text: blindsInfo ? `Nueva mano · ${blindsInfo}` : 'Nueva mano repartida',
        isSystem: true,
        systemMeta: {
          kind: 'deal',
          pot: state.pot,
          blindsInfo,
        },
      },
    ];
  }

  if (ev.type === 'stage' && ev.stage) {
    const entries: Omit<ChatMessage, 'id' | 'timestamp'>[] = [];
    if (state.lastActionSummary) {
      const summary = state.lastActionSummary;
      entries.push({
        sender: 'Crupier',
        text: describeAction(summary, myUserId),
        isSystem: true,
        systemMeta: {
          kind: 'action',
          action: summary.action,
          actor: displayName(summary.actorId, summary.username, myUserId),
          amount: summary.amount,
          pot: state.pot,
        },
      });
    }
    entries.push({
      sender: 'Crupier',
      text: `Se repartió el ${STAGE_DISPLAY[ev.stage]}`,
      isSystem: true,
      systemMeta: {
        kind: 'stage',
        stage: ev.stage,
        communityCards: [...state.communityCards],
        pot: state.pot,
      },
    });
    return entries;
  }

  if (ev.type === 'action' && state.lastActionSummary) {
    const summary = state.lastActionSummary;
    return [
      {
        sender: 'Crupier',
        text: describeAction(summary, myUserId),
        isSystem: true,
        systemMeta: {
          kind: 'action',
          action: summary.action,
          actor: displayName(summary.actorId, summary.username, myUserId),
          amount: summary.amount,
          pot: state.pot,
        },
      },
    ];
  }

  if (ev.type === 'showdown' && state.showdownResults?.winners.length) {
    const winners = state.showdownResults.winners.map((w) => ({
      name: displayName(w.playerId, w.username, myUserId),
      amountWon: w.amountWon,
      handName: w.handName,
    }));
    const text =
      winners.length > 1
        ? `Bote dividido (${winners.length} ganadores)`
        : `${winners[0].name} ganó ${formatChips(winners[0].amountWon)} (${winners[0].handName})`;
    return [
      {
        sender: 'Crupier',
        text,
        isSystem: true,
        systemMeta: {
          kind: 'showdown',
          winners,
          communityCards: [...state.communityCards],
          pot: state.pot,
        },
      },
    ];
  }

  return [];
}

export function buildTableNarration(
  state: TableState | null,
  myUserId: string
): TableNarration {
  if (!state) {
    return {
      headline: 'Conectando con la mesa…',
      detail: null,
      nextLabel: null,
      isMyTurn: false,
      dealerLogText: null,
    };
  }

  const dealerLogText = buildDealerLog(state, myUserId);

  if (state.stage === 'WAITING') {
    const active = state.players.filter((p) => p.isActive).length;
    const ready = state.players.filter((p) => p.isActive && p.isReady).length;
    if (active < 2) {
      return {
        headline: 'Esperando más jugadores para iniciar',
        detail: 'Comparte el código de sala para invitar',
        nextLabel: null,
        isMyTurn: false,
        dealerLogText,
      };
    }
    return {
      headline: 'Esperando confirmación de los jugadores',
      detail: `${ready} de ${active} listos para empezar`,
      nextLabel: null,
      isMyTurn: false,
      dealerLogText,
    };
  }

  if (state.stage === 'SHOWDOWN') {
    const winners = state.showdownResults?.winners ?? [];
    if (winners.length === 1) {
      const w = winners[0];
      const who = displayName(w.playerId, w.username, myUserId);
      return {
        headline: `${who} gana ${formatChips(w.amountWon)} · ${w.handName}`,
        detail: 'Siguiente mano en unos segundos',
        nextLabel: null,
        isMyTurn: false,
        dealerLogText,
      };
    }
    if (winners.length > 1) {
      const names = winners.map((w) => displayName(w.playerId, w.username, myUserId)).join(' y ');
      return {
        headline: `Bote dividido entre ${names}`,
        detail: 'Siguiente mano en unos segundos',
        nextLabel: null,
        isMyTurn: false,
        dealerLogText,
      };
    }
    return {
      headline: 'Mano finalizada',
      detail: 'Siguiente mano en unos segundos',
      nextLabel: null,
      isMyTurn: false,
      dealerLogText,
    };
  }

  const actor = state.currentTurn >= 0 ? state.players[state.currentTurn] : undefined;
  const isMyTurn = Boolean(actor && actor.id === myUserId);

  let headline = `Ronda ${STAGE_DISPLAY[state.stage]}`;
  if (actor) {
    const toCall = Math.max(0, state.currentHighestBet - actor.currentBet);
    const needed = Math.min(actor.chips, toCall);
    if (isMyTurn) {
      headline =
        needed === 0
          ? 'Es tu turno — puedes pasar gratis o apostar'
          : `Es tu turno — iguala con ${formatChips(needed)}, sube o retírate`;
    } else {
      headline =
        needed === 0
          ? `Turno de ${actor.username} — puede pasar o apostar`
          : `Turno de ${actor.username} — necesita ${formatChips(needed)} para igualar`;
    }
  }

  let detail: string | null = null;
  if (state.lastEvent?.type === 'deal') {
    detail = `Cartas repartidas · Ciegas ${state.smallBlind}/${state.bigBlind}`;
  } else if (state.lastEvent?.type === 'stage' && state.lastEvent.stage) {
    const stageTxt = `Se repartió el ${STAGE_DISPLAY[state.lastEvent.stage]}`;
    detail = state.lastActionSummary
      ? `${describeAction(state.lastActionSummary, myUserId)} · ${stageTxt}`
      : stageTxt;
  } else if (state.lastActionSummary) {
    detail = describeAction(state.lastActionSummary, myUserId);
  }

  let nextLabel: string | null = null;
  if (state.nextTurn !== undefined && state.nextTurn >= 0) {
    const nextP = state.players[state.nextTurn];
    if (nextP) {
      nextLabel = displayName(nextP.id, nextP.username, myUserId);
    }
  } else if (actor) {
    nextLabel = NEXT_STAGE_NAME[state.stage];
  }

  return {
    headline,
    detail,
    nextLabel,
    isMyTurn,
    dealerLogText,
  };
}
