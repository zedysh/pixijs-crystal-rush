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

/** The look. Classic (wood, felt, rendered in Blender) is the default; `?theme=crystal` is the purple reskin. */
export type ThemeName = 'classic' | 'crystal';
const themeName: ThemeName =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('theme') === 'crystal' ? 'crystal' : 'classic';

export const CHIP_VALUES = [0.5, 1, 5, 25, 100] as const;
export type ChipValue = (typeof CHIP_VALUES)[number];
type ChipColors = Record<ChipValue, { face: number; edge: number; text: number }>;
const CRYSTAL_CHIPS: ChipColors = {
  0.5: { face: 0xb9b2d6, edge: 0xede7ff, text: 0x170e2b },
  1: { face: 0x5fd3c6, edge: 0xd9fffa, text: 0x0f2b29 },
  5: { face: 0xe0315f, edge: 0xffd1dc, text: 0xffffff },
  25: { face: 0x7a5cff, edge: 0xdcd3ff, text: 0xffffff },
  100: { face: 0xf2c879, edge: 0xfff3d6, text: 0x3a2508 },
};
// The colours players already know from a casino floor: blue 1, red 5, green 25, black 100.
const CLASSIC_CHIPS: ChipColors = {
  0.5: { face: 0xd9d6cf, edge: 0x8a8f9c, text: 0x1a1a1e },
  1: { face: 0x2447b8, edge: 0xf2f2f2, text: 0xffffff },
  5: { face: 0xc8151f, edge: 0xf2f2f2, text: 0xffffff },
  25: { face: 0x1f8a3c, edge: 0xf2f2f2, text: 0xffffff },
  100: { face: 0x17171a, edge: 0xf2f2f2, text: 0xffffff },
};
export const CHIP_COLORS: ChipColors = themeName === 'classic' ? CLASSIC_CHIPS : CRYSTAL_CHIPS;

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
  strikeLead: 950,
  strikeEach: 430,
  strikeTail: 700,
  spin: 5_600,
  resultHold: 1_400,
  payoutHold: 2_600,
};

/** Win tiers as a multiple of total stake. */
export const WIN_TIERS = { big: 15, mega: 40, epic: 100 } as const;

// ---------- themes ----------
// Every material colour the scene uses. `?theme=crystal` swaps the wood and green felt for the
// purple crystal look, which is how a studio reskins one game engine for another brand.
export interface Theme {
  name: ThemeName;
  room: [inner: number, mid: number, outer: number];
  lattice: number;
  felt: [top: number, bottom: number];
  rail: [top: number, bottom: number];
  trim: number;
  line: number;
  red: number;
  black: number;
  green: number;
  wheelRim: [light: number, dark: number];
  wheelSide: [dark: number, light: number];
  bowl: [deep: number, lip: number];
  cone: [light: number, dark: number];
  pocket: [a: number, b: number];
  metal: [dark: number, light: number, mid: number];
  gem: [light: number, mid: number, dark: number];
}

const CRYSTAL: Theme = {
  name: 'crystal',
  room: [0x3a2670, 0x170e2b, 0x08040f],
  lattice: 0x8af5e8,
  felt: [0x57339c, 0x341d66],
  rail: [0x33204f, 0x0f0820],
  trim: 0xf2c879,
  line: 0xf3edff,
  red: 0xe0315f,
  black: 0x120c1e,
  green: 0x1fa883,
  wheelRim: [0x5a3a8c, 0x1a0f30],
  wheelSide: [0x0d0719, 0x4a3078],
  bowl: [0x0f0820, 0x4a3078],
  cone: [0x7c5cc4, 0x1e1238],
  pocket: [0x1a1030, 0x231742],
  metal: [0x6e4f1e, 0xfff3d0, 0xd3a652],
  gem: [0xeafffc, 0x8af5e8, 0x7a5cff],
};

const CLASSIC: Theme = {
  name: 'classic',
  room: [0x34343a, 0x151517, 0x050506],
  lattice: 0xffffff,
  felt: [0x1f7a36, 0x12551f],
  rail: [0x6e2a10, 0x2a0f06],
  trim: 0xe9c98a,
  line: 0xf4f3ec,
  red: 0xc8151f,
  black: 0x0e0e10,
  green: 0x128a3a,
  wheelRim: [0x7e3214, 0x34120a],
  wheelSide: [0x220c05, 0x6e2a10],
  bowl: [0x9a7448, 0xd6ae7e],
  cone: [0xe2c08e, 0x8a6a42],
  pocket: [0x16161a, 0x1e1e24],
  metal: [0x5c3d20, 0xffe9d2, 0xc98a5c],
  gem: [0xeafffc, 0x8af5e8, 0x2a9d8f],
};

export const THEME: Theme = themeName === 'classic' ? CLASSIC : CRYSTAL;
