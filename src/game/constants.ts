// Rules, palette and timing for Crystal Rush. One place to tune the feel.

/** European single-zero wheel, clockwise from 0. */
export const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const;

export const RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export type NumberColor = 'red' | 'black' | 'green';
export const colorOf = (n: number): NumberColor =>
  n === 0 ? 'green' : RED_NUMBERS.has(n) ? 'red' : 'black';

export const PALETTE = {
  geode: 0x170e2b,
  felt: 0x2a1847,
  feltDeep: 0x1f1238,
  line: 0x6b4fa0,
  quartz: 0xede7ff,
  shard: 0x8af5e8,
  ruby: 0xe0315f,
  onyx: 0x221a3a,
  jade: 0x1f9e7a,
  champagne: 0xf2c879,
} as const;

export const CHIP_VALUES = [0.5, 1, 5, 25, 100] as const;
export type ChipValue = (typeof CHIP_VALUES)[number];
export const CHIP_COLORS: Record<ChipValue, { face: number; edge: number; text: number }> = {
  0.5: { face: 0xb9b2d6, edge: 0xede7ff, text: 0x170e2b },
  1: { face: 0x5fd3c6, edge: 0xd9fffa, text: 0x0f2b29 },
  5: { face: 0xe0315f, edge: 0xffd1dc, text: 0xffffff },
  25: { face: 0x7a5cff, edge: 0xdcd3ff, text: 0xffffff },
  100: { face: 0xf2c879, edge: 0xfff3d6, text: 0x3a2508 },
};

export const LIMITS = { minBet: 0.5, maxStraight: 100, maxOutside: 500, maxTotal: 1000 };
export const START_BALANCE = 1000;

/** Bet keys: n:17 straight-up, plus outside bets. */
export type OutsideBet =
  | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high'
  | 'd1' | 'd2' | 'd3' | 'c1' | 'c2' | 'c3';
export type BetKey = `n:${number}` | OutsideBet;
export type Bets = Partial<Record<BetKey, number>>;

/** Numbers each bet covers. Column c1 holds 1, 4, 7 … 34. */
export function coveredNumbers(key: BetKey): number[] {
  if (key.startsWith('n:')) return [Number(key.slice(2))];
  const all = Array.from({ length: 36 }, (_, i) => i + 1);
  switch (key as OutsideBet) {
    case 'red': return all.filter((n) => RED_NUMBERS.has(n));
    case 'black': return all.filter((n) => !RED_NUMBERS.has(n));
    case 'odd': return all.filter((n) => n % 2 === 1);
    case 'even': return all.filter((n) => n % 2 === 0);
    case 'low': return all.filter((n) => n <= 18);
    case 'high': return all.filter((n) => n >= 19);
    case 'd1': return all.filter((n) => n <= 12);
    case 'd2': return all.filter((n) => n >= 13 && n <= 24);
    case 'd3': return all.filter((n) => n >= 25);
    case 'c1': return all.filter((n) => n % 3 === 1);
    case 'c2': return all.filter((n) => n % 3 === 2);
    case 'c3': return all.filter((n) => n % 3 === 0);
  }
  return [];
}

/** Profit multiple (stake is returned on top) when the bet wins without a strike. */
export function basePayout(key: BetKey): number {
  if (key.startsWith('n:')) return 29; // straight-ups pay 29:1 unless struck
  if (key.startsWith('d') || key.startsWith('c')) return 2;
  return 1;
}

export const OUTSIDE_LABELS: Record<OutsideBet, string> = {
  red: 'Red', black: 'Black', odd: 'Odd', even: 'Even', low: '1–18', high: '19–36',
  d1: '1st 12', d2: '2nd 12', d3: '3rd 12', c1: '2:1', c2: '2:1', c3: '2:1',
};

/** Multipliers a strike can carry, with weights. */
export const STRIKE_TABLE: ReadonlyArray<[mult: number, weight: number]> = [
  [50, 40], [100, 26], [150, 14], [200, 9], [250, 5], [300, 3], [400, 2], [500, 1],
];
/** How many numbers get struck per round (1–10), with weights. */
export const STRIKE_COUNT_TABLE: ReadonlyArray<[count: number, weight: number]> = [
  [1, 10], [2, 22], [3, 26], [4, 18], [5, 11], [6, 6], [7, 3], [8, 2], [9, 1], [10, 1],
];

/** Round timing in ms. `?bet=6` in the URL shortens the betting window for demos. */
export const TIMING = {
  betting: 12_000,
  closedPause: 700,
  strikeLead: 500,
  strikeEach: 430,
  strikeTail: 700,
  spin: 5_600,
  resultHold: 1_400,
  payoutHold: 2_600,
};

/** Win tiers as a multiple of total stake. */
export const WIN_TIERS = { big: 15, mega: 40, epic: 100 } as const;
