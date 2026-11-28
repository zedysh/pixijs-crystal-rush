/**
 * The rules of Crystal Rush: the wheel, the bets, what they pay, the strike tables and the round
 * clock. Pure data and pure functions with no DOM, no PixiJS and no randomness, so the server,
 * the client and the tests all read the same file.
 *
 * All money is whole cents (see money.ts). All times are milliseconds.
 */
import type { Cents } from './money';

/** European single-zero wheel, clockwise from 0. */
export const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const;

/** Pockets on the wheel: 0 to 36. */
export const POCKETS = WHEEL_ORDER.length;

/** The eighteen red numbers on a roulette layout. Zero is green; the rest are black. */
export const RED_NUMBERS: ReadonlySet<number> = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

/** A pocket's colour. */
export type NumberColor = 'red' | 'black' | 'green';
export const colorOf = (n: number): NumberColor => (n === 0 ? 'green' : RED_NUMBERS.has(n) ? 'red' : 'black');

// ---------- bets ----------

/** Every outside bet: the six even-money bets, three dozens (`d1`–`d3`) and three columns (`c1`–`c3`). */
export const OUTSIDE_BETS = ['red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3'] as const;
export type OutsideBet = (typeof OUTSIDE_BETS)[number];
/** A bet spot: `n:17` is a straight-up on 17, the rest are outside bets. */
export type BetKey = `n:${number}` | OutsideBet;
/** What a player has on the table: cents per spot. A spot with nothing on it is absent. */
export type Bets = Partial<Record<BetKey, Cents>>;

/** True for a straight-up key (`n:17`). */
export const isStraight = (key: BetKey): key is `n:${number}` => key.startsWith('n:');

/** The number a straight-up key points at, or null when the key is not a valid pocket. */
export function straightNumber(key: BetKey): number | null {
  if (!isStraight(key)) return null;
  const n = Number(key.slice(2));
  return Number.isInteger(n) && n >= 0 && n < POCKETS ? n : null;
}

const NUMBERS_1_TO_36 = Array.from({ length: 36 }, (_, i) => i + 1);
const OUTSIDE_COVER: Record<OutsideBet, readonly number[]> = {
  red: NUMBERS_1_TO_36.filter((n) => RED_NUMBERS.has(n)),
  black: NUMBERS_1_TO_36.filter((n) => !RED_NUMBERS.has(n)),
  odd: NUMBERS_1_TO_36.filter((n) => n % 2 === 1),
  even: NUMBERS_1_TO_36.filter((n) => n % 2 === 0),
  low: NUMBERS_1_TO_36.filter((n) => n <= 18),
  high: NUMBERS_1_TO_36.filter((n) => n >= 19),
  d1: NUMBERS_1_TO_36.filter((n) => n <= 12),
  d2: NUMBERS_1_TO_36.filter((n) => n >= 13 && n <= 24),
  d3: NUMBERS_1_TO_36.filter((n) => n >= 25),
  // Column c1 holds 1, 4, 7 … 34.
  c1: NUMBERS_1_TO_36.filter((n) => n % 3 === 1),
  c2: NUMBERS_1_TO_36.filter((n) => n % 3 === 2),
  c3: NUMBERS_1_TO_36.filter((n) => n % 3 === 0),
};

/** Numbers a bet wins on. An unknown key covers nothing. Zero is only covered by its straight-up. */
export function coveredNumbers(key: BetKey): readonly number[] {
  if (isStraight(key)) {
    const n = straightNumber(key);
    return n === null ? [] : [n];
  }
  // Keys arrive from the wire, so this must not find inherited properties such as "constructor".
  return Object.hasOwn(OUTSIDE_COVER, key) ? OUTSIDE_COVER[key] : [];
}

/** Whether a bet wins on a number. Same answer as `coveredNumbers(key).includes(n)`, without building the list. */
export const covers = (key: BetKey, n: number): boolean => (isStraight(key) ? straightNumber(key) === n : coveredNumbers(key).includes(n));

/** What an unstruck straight-up pays, as profit on the stake. Lower than the classic 35:1: the gap funds the strikes. */
export const STRAIGHT_PAYOUT = 29;

/** Profit multiple when the bet wins without a strike. The stake is returned on top. */
export function basePayout(key: BetKey): number {
  if (isStraight(key)) return STRAIGHT_PAYOUT;
  if (key.startsWith('d') || key.startsWith('c')) return 2;
  return 1;
}

export const OUTSIDE_LABELS: Record<OutsideBet, string> = {
  red: 'Red',
  black: 'Black',
  odd: 'Odd',
  even: 'Even',
  low: '1–18',
  high: '19–36',
  d1: '1st 12',
  d2: '2nd 12',
  d3: '3rd 12',
  c1: '2:1',
  c2: '2:1',
  c3: '2:1',
};

// ---------- strikes ----------
// Before each spin some numbers are struck and carry a multiplier. Both tables are integer
// weights; docs/math.md derives the return to player from them and rtp.test.ts guards it.

/** Multiplier a strike carries (profit on the stake), with its weight per 1,000. */
export const STRIKE_TABLE: ReadonlyArray<readonly [mult: number, weight: number]> = [
  [50, 570],
  [100, 235],
  [150, 100],
  [200, 48],
  [250, 22],
  [300, 12],
  [400, 8],
  [500, 5],
];

/** How many numbers are struck in a round, with its weight per 100. */
export const STRIKE_COUNT_TABLE: ReadonlyArray<readonly [count: number, weight: number]> = [
  [1, 10],
  [2, 22],
  [3, 26],
  [4, 18],
  [5, 11],
  [6, 6],
  [7, 3],
  [8, 2],
  [9, 1],
  [10, 1],
];

// ---------- table ----------

/** Chip denominations in cents, smallest first. The order is also the order of the rendered chip strip. */
export const CHIP_VALUES = [50, 100, 500, 2500, 10000] as const;
export type ChipValue = (typeof CHIP_VALUES)[number];

/** Table limits in cents. Every stake is a multiple of `minBet`. */
export const LIMITS = { minBet: 50, maxStraight: 10_000, maxOutside: 50_000, maxTotal: 100_000 } as const;

/** The most a spot can hold. */
export const spotMax = (key: BetKey): Cents => (isStraight(key) ? LIMITS.maxStraight : LIMITS.maxOutside);

/** Demo wallet, in cents. */
export const START_BALANCE: Cents = 100_000;

/** Round clock in ms. `?bet=6` in the URL shortens the betting window for demos. */
export const TIMING = {
  betting: 12_000,
  closedPause: 700,
  strikeLead: 950,
  strikeEach: 430,
  strikeTail: 700,
  spin: 5_600,
  resultHold: 1_400,
  payoutHold: 2_600,
} as const;

/** Shortest and longest betting window a client may ask for, in ms. */
export const BETTING_WINDOW = { min: 3_000, max: 30_000 } as const;

/**
 * The shortest a whole round can be, from one "bets open" to the next, in ms. Regulators set a
 * floor on this (5 s for table games under UKGC RTS 14); a test asserts the demo stays above it.
 */
export const minRoundMs = (bettingMs: number = BETTING_WINDOW.min): number =>
  bettingMs +
  TIMING.closedPause +
  TIMING.strikeLead +
  TIMING.strikeEach +
  TIMING.strikeTail +
  TIMING.spin +
  TIMING.resultHold +
  TIMING.payoutHold;
