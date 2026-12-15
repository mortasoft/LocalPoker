export interface WinProbabilityResult {
  winPct: number;
  tiePct: number;
  equityPct: number;
  currentHandName: string | null;
}

const RANK_MAP: Record<string, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const SUIT_MAP: Record<string, number> = {
  h: 0,
  d: 1,
  c: 2,
  s: 3,
};

const CATEGORY_NAMES = [
  'Carta Alta',
  'Par',
  'Doble Par',
  'Tercia',
  'Escalera',
  'Color',
  'Full House',
  'Póker',
  'Escalera de Color',
  'Escalera Real',
] as const;

const WHEEL_MASK = (1 << 12) | 0b1111; // A, 2, 3, 4, 5

export function parseCardCode(code: string): number {
  if (!code || code === '?') return -1;
  const suitChar = code.slice(-1).toLowerCase();
  const rankStr = code.slice(0, -1).toUpperCase();
  const rank = RANK_MAP[rankStr];
  const suit = SUIT_MAP[suitChar];
  if (!rank || suit === undefined) return -1;
  return suit * 13 + (rank - 2);
}

function highestStraightRank(mask: number): number {
  for (let top = 12; top >= 4; top--) {
    const window = 0b11111 << (top - 4);
    if ((mask & window) === window) {
      return top + 2; // 6..14
    }
  }
  if ((mask & WHEEL_MASK) === WHEEL_MASK) {
    return 5;
  }
  return 0;
}

function topNRanksFromMask(mask: number, count: number): number[] {
  const res: number[] = [];
  for (let r = 12; r >= 0 && res.length < count; r--) {
    if (mask & (1 << r)) {
      res.push(r + 2);
    }
  }
  return res;
}

function encodeScore(
  category: number,
  t0 = 0,
  t1 = 0,
  t2 = 0,
  t3 = 0,
  t4 = 0
): number {
  return (
    (category << 20) |
    (t0 << 16) |
    (t1 << 12) |
    (t2 << 8) |
    (t3 << 4) |
    t4
  );
}

/**
 * Evaluates 5 to 7 encoded cards (0..51) and returns a packed comparable integer score.
 * Higher score strictly means a better poker hand.
 */
export function evaluateCardsFast(cards: number[]): { score: number; category: number } {
  const rankCounts = new Int32Array(15); // 2..14
  const suitMasks = new Int32Array(4);
  const suitCounts = new Int32Array(4);
  let allMask = 0;

  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const suit = Math.floor(c / 13);
    const rankIdx = c % 13;
    const rank = rankIdx + 2;
    rankCounts[rank]++;
    suitMasks[suit] |= 1 << rankIdx;
    suitCounts[suit]++;
    allMask |= 1 << rankIdx;
  }

  // Check Flush / Straight Flush
  let flushSuit = -1;
  for (let s = 0; s < 4; s++) {
    if (suitCounts[s] >= 5) {
      flushSuit = s;
      break;
    }
  }

  if (flushSuit !== -1) {
    const sfHigh = highestStraightRank(suitMasks[flushSuit]);
    if (sfHigh > 0) {
      const cat = sfHigh === 14 ? 9 : 8;
      return { category: cat, score: encodeScore(cat, sfHigh) };
    }
  }

  // Group ranks by frequency (descending rank order)
  let quad = 0;
  let trip1 = 0;
  let trip2 = 0;
  let pair1 = 0;
  let pair2 = 0;

  for (let r = 14; r >= 2; r--) {
    const cnt = rankCounts[r];
    if (cnt === 4) {
      quad = r;
    } else if (cnt === 3) {
      if (!trip1) trip1 = r;
      else if (!trip2) trip2 = r;
    } else if (cnt === 2) {
      if (!pair1) pair1 = r;
      else if (!pair2) pair2 = r;
    }
  }

  if (quad > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== quad && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return { category: 7, score: encodeScore(7, quad, kicker) };
  }

  if (trip1 > 0 && (trip2 > 0 || pair1 > 0)) {
    const fullPair = Math.max(trip2, pair1);
    return { category: 6, score: encodeScore(6, trip1, fullPair) };
  }

  if (flushSuit !== -1) {
    const top5 = topNRanksFromMask(suitMasks[flushSuit], 5);
    return {
      category: 5,
      score: encodeScore(5, top5[0], top5[1], top5[2], top5[3], top5[4]),
    };
  }

  const straightHigh = highestStraightRank(allMask);
  if (straightHigh > 0) {
    return { category: 4, score: encodeScore(4, straightHigh) };
  }

  if (trip1 > 0) {
    const kickers: number[] = [];
    for (let r = 14; r >= 2 && kickers.length < 2; r--) {
      if (r !== trip1 && rankCounts[r] > 0) kickers.push(r);
    }
    return {
      category: 3,
      score: encodeScore(3, trip1, kickers[0] || 0, kickers[1] || 0),
    };
  }

  if (pair1 > 0 && pair2 > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== pair1 && r !== pair2 && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return { category: 2, score: encodeScore(2, pair1, pair2, kicker) };
  }

  if (pair1 > 0) {
    const kickers: number[] = [];
    for (let r = 14; r >= 2 && kickers.length < 3; r--) {
      if (r !== pair1 && rankCounts[r] > 0) kickers.push(r);
    }
    return {
      category: 1,
      score: encodeScore(
        1,
        pair1,
        kickers[0] || 0,
        kickers[1] || 0,
        kickers[2] || 0
      ),
    };
  }

  const top5 = topNRanksFromMask(allMask, 5);
  return {
    category: 0,
    score: encodeScore(0, top5[0] || 0, top5[1] || 0, top5[2] || 0, top5[3] || 0, top5[4] || 0),
  };
}

/**
 * Estimates win/tie equity using Monte Carlo simulation based strictly on
 * the player's known hole cards, visible community cards, and active opponent count.
 */
export function calculateWinProbability(
  myCards: string[],
  communityCards: string[],
  opponentsCount: number,
  iterations = 500
): WinProbabilityResult {
  const hero = myCards.map(parseCardCode).filter((c) => c >= 0);
  const board = communityCards.map(parseCardCode).filter((c) => c >= 0);

  if (hero.length < 2) {
    return { winPct: 0, tiePct: 0, equityPct: 0, currentHandName: null };
  }

  const currentHandName =
    hero.length + board.length >= 5
      ? CATEGORY_NAMES[evaluateCardsFast([...hero, ...board]).category]
      : hero[0] % 13 === hero[1] % 13
        ? 'Par de mano'
        : null;

  if (opponentsCount <= 0) {
    return { winPct: 100, tiePct: 0, equityPct: 100, currentHandName };
  }

  const used = new Set<number>([...hero, ...board]);
  const remaining: number[] = [];
  for (let c = 0; c < 52; c++) {
    if (!used.has(c)) remaining.push(c);
  }

  const missingBoard = Math.max(0, 5 - board.length);
  const cardsNeeded = missingBoard + opponentsCount * 2;
  if (cardsNeeded > remaining.length) {
    return { winPct: 0, tiePct: 0, equityPct: 0, currentHandName };
  }

  let wins = 0;
  let ties = 0;
  const hero7 = new Array<number>(7);
  const opp7 = new Array<number>(7);
  hero7[0] = hero[0];
  hero7[1] = hero[1];

  for (let iter = 0; iter < iterations; iter++) {
    // Partial Fisher-Yates shuffle for only the cards needed in this simulation
    for (let i = 0; i < cardsNeeded; i++) {
      const j = i + Math.floor(Math.random() * (remaining.length - i));
      const tmp = remaining[i];
      remaining[i] = remaining[j];
      remaining[j] = tmp;
    }

    for (let b = 0; b < board.length; b++) {
      hero7[2 + b] = board[b];
      opp7[2 + b] = board[b];
    }
    for (let m = 0; m < missingBoard; m++) {
      const card = remaining[m];
      hero7[2 + board.length + m] = card;
      opp7[2 + board.length + m] = card;
    }

    const heroScore = evaluateCardsFast(hero7).score;
    let bestOppScore = -1;

    for (let o = 0; o < opponentsCount; o++) {
      const base = missingBoard + o * 2;
      opp7[0] = remaining[base];
      opp7[1] = remaining[base + 1];
      const oppScore = evaluateCardsFast(opp7).score;
      if (oppScore > bestOppScore) {
        bestOppScore = oppScore;
      }
    }

    if (heroScore > bestOppScore) {
      wins++;
    } else if (heroScore === bestOppScore) {
      ties++;
    }
  }

  const winPct = Math.round((wins / iterations) * 100);
  const tiePct = Math.round((ties / iterations) * 100);
  const equityPct = Math.round(((wins + ties * 0.5) / iterations) * 100);

  return {
    winPct,
    tiePct,
    equityPct,
    currentHandName,
  };
}
