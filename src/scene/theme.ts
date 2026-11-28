/**
 * Every colour the scene and the chrome use, per look. Classic (wood, green felt, rendered in
 * Blender) is the default; `?theme=crystal` swaps each material for the purple crystal skin,
 * which is how one game is reskinned for another brand without touching the scene code.
 */
import type { ChipValue } from '../engine/rules';

/** Named colours shared by effects and text, independent of the look. */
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

type ChipColors = Record<ChipValue, { face: number; edge: number; text: number }>;
const CRYSTAL_CHIPS: ChipColors = {
  50: { face: 0xb9b2d6, edge: 0xede7ff, text: 0x170e2b },
  100: { face: 0x5fd3c6, edge: 0xd9fffa, text: 0x0f2b29 },
  500: { face: 0xe0315f, edge: 0xffd1dc, text: 0xffffff },
  2500: { face: 0x7a5cff, edge: 0xdcd3ff, text: 0xffffff },
  10000: { face: 0xf2c879, edge: 0xfff3d6, text: 0x3a2508 },
};
// The colours players already know from a casino floor: blue 1, red 5, green 25, black 100.
const CLASSIC_CHIPS: ChipColors = {
  50: { face: 0xd9d6cf, edge: 0x8a8f9c, text: 0x1a1a1e },
  100: { face: 0x2447b8, edge: 0xf2f2f2, text: 0xffffff },
  500: { face: 0xc8151f, edge: 0xf2f2f2, text: 0xffffff },
  2500: { face: 0x1f8a3c, edge: 0xf2f2f2, text: 0xffffff },
  10000: { face: 0x17171a, edge: 0xf2f2f2, text: 0xffffff },
};
/** Face, edge and text colour per chip denomination (cents), for the drawn chips and the tray. */
export const CHIP_COLORS: ChipColors = themeName === 'classic' ? CLASSIC_CHIPS : CRYSTAL_CHIPS;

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

/** The look in use for this page load. */
export const THEME: Theme = themeName === 'classic' ? CLASSIC : CRYSTAL;
