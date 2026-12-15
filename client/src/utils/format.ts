export function formatChips(value: number): string {
  return Math.round(value).toLocaleString('es-MX');
}

export function formatChipsCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${trim(value / 1_000_000)}M`;
  if (abs >= 10_000) return `${trim(value / 1_000)}K`;
  return Math.round(value).toLocaleString('es-MX');
}

function trim(n: number): string {
  return (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');
}

export const STAGE_LABELS: Record<string, string> = {
  WAITING: 'En espera',
  PRE_FLOP: 'Pre-flop',
  FLOP: 'Flop',
  TURN: 'Turn',
  RIVER: 'River',
  SHOWDOWN: 'Showdown',
};

export interface StakeTier {
  id: string;
  name: string;
  sb: number;
  bb: number;
  gradient: string;
  accent: string;
}

export const STAKE_TIERS: StakeTier[] = [
  {
    id: 'bronze',
    name: 'Bronce',
    sb: 10,
    bb: 20,
    gradient: 'linear-gradient(135deg, #8a5a32 0%, #c58b57 50%, #6b4122 100%)',
    accent: '#e0a875',
  },
  {
    id: 'silver',
    name: 'Plata',
    sb: 25,
    bb: 50,
    gradient: 'linear-gradient(135deg, #6b7280 0%, #d1d5db 50%, #4b5563 100%)',
    accent: '#e5e7eb',
  },
  {
    id: 'gold',
    name: 'Oro',
    sb: 50,
    bb: 100,
    gradient: 'linear-gradient(135deg, #9c711f 0%, #f3dc94 50%, #75531a 100%)',
    accent: '#f3dc94',
  },
  {
    id: 'diamond',
    name: 'Diamante',
    sb: 100,
    bb: 200,
    gradient: 'linear-gradient(135deg, #1e3a8a 0%, #93c5fd 50%, #312e81 100%)',
    accent: '#bfdbfe',
  },
];

export function tierForBlinds(bb: number): StakeTier {
  let match = STAKE_TIERS[0];
  for (const t of STAKE_TIERS) {
    if (bb >= t.bb) match = t;
  }
  return match;
}
