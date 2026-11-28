// Pre-rendered art (Blender, see /blender): the wheel in three sprites, and for the classic look
// the table for each orientation and the floor. Each comes in two sizes: phones and Lite mode
// take the half-size set, which is less than half the download and a quarter of the GPU memory.
// Only the URLs live in this module; an image is fetched when its loader is called.
import { Assets, Rectangle, Texture } from 'pixi.js';
import { CHIP_VALUES, type ChipValue } from '../engine/rules';
import { THEME } from './theme';
import crystalBase from '../assets/wheel/base.webp';
import crystalBaseSm from '../assets/wheel/base-sm.webp';
import crystalRotor from '../assets/wheel/rotor.webp';
import crystalRotorSm from '../assets/wheel/rotor-sm.webp';
import crystalTurret from '../assets/wheel/turret.webp';
import crystalTurretSm from '../assets/wheel/turret-sm.webp';
import classicBase from '../assets/classic/base.webp';
import classicBaseSm from '../assets/classic/base-sm.webp';
import classicRotor from '../assets/classic/rotor.webp';
import classicRotorSm from '../assets/classic/rotor-sm.webp';
import classicTurret from '../assets/classic/turret.webp';
import classicTurretSm from '../assets/classic/turret-sm.webp';
import tableLand from '../assets/classic/table-land.webp';
import tableLandSm from '../assets/classic/table-land-sm.webp';
import tablePort from '../assets/classic/table-port.webp';
import tablePortSm from '../assets/classic/table-port-sm.webp';
import floorUrl from '../assets/classic/floor.webp';
import floorSmUrl from '../assets/classic/floor-sm.webp';
import chipsUrl from '../assets/classic/chips.webp';
import classic from '../assets/classic/layout.json';

/** Framing of a render: full-size pixel dimensions, where the wheel axis sits, and scale. */
export interface RenderMeta {
  w: number;
  h: number;
  ax: number;
  ay: number;
  pxPerUnit: number;
}

/** Where each wheel render sits and how big it is: size in px, anchor as a fraction, and px per design unit. */
export interface WheelArt {
  base: RenderMeta;
  turret: RenderMeta;
  rotor: RenderMeta;
  /** Crystal centre above the wheel axis, in design px. The lightning starts here. */
  gemY: number;
  /** The pocket numbers are part of the rotor render, so the live text layer is not needed. */
  bakedNumbers: boolean;
}

/**
 * A rendered table. Everything is a fraction of the image, exported from the Blender camera, so
 * the hit areas sit exactly on the printed cloth: `q` is a spot's four corners, `c` its centre.
 */
export interface TableArt {
  w: number;
  h: number;
  far: number; // y of the far rail's outer edge
  near: number; // y of the near rail's outer edge; below it is the table's side
  spots: Record<string, { q: number[]; c: number[] }>;
}

const isClassic = THEME.name === 'classic';

/** Metadata for the wheel renders of the look in use. */
export const WHEEL_ART: WheelArt = isClassic
  ? { ...classic.wheel, bakedNumbers: true }
  : {
      base: { w: 1064, h: 752, ax: 0.5, ay: 0.4787234, pxPerUnit: 250.43478 },
      turret: { w: 176, h: 212, ax: 0.5, ay: 0.9056604, pxPerUnit: 250.43478 },
      rotor: { w: 832, h: 832, ax: 0.5, ay: 0.5, pxPerUnit: 252.12121 },
      gemY: -61,
      bakedNumbers: false,
    };

/**
 * The half-size wheel set is sharp up to this wheel radius in device pixels (a little upscaling
 * allowed); anything larger takes the full-size set.
 */
export const WHEEL_SMALL_UNTIL = WHEEL_ART.base.pxPerUnit * 0.6;

/** Only the classic look has a rendered table; the crystal table is drawn with Graphics. */
export const TABLE_ART: { landscape: TableArt; portrait: TableArt } | null = isClassic
  ? { landscape: classic.land, portrait: classic.port }
  : null;

/** The three wheel renders: static base, rotor (spun in code) and turret (drawn over the ball). */
export interface WheelTextures {
  base: Texture;
  rotor: Texture;
  turret: Texture;
}

/** Load the wheel renders for the look in use. `small` picks the half-size set for phones and Lite mode. */
export async function loadWheelTextures(small: boolean): Promise<WheelTextures> {
  const urls = isClassic
    ? small
      ? [classicBaseSm, classicRotorSm, classicTurretSm]
      : [classicBase, classicRotor, classicTurret]
    : small
      ? [crystalBaseSm, crystalRotorSm, crystalTurretSm]
      : [crystalBase, crystalRotor, crystalTurret];
  // Mipmaps: the rotor turns while drawn smaller than its pixels, and thin frets shimmer without them.
  const res: Record<string, Texture> = await Assets.load(urls.map((src) => ({ src, data: { autoGenerateMipmaps: true } })));
  return { base: res[urls[0]], rotor: res[urls[1]], turret: res[urls[2]] };
}

/** Load the rendered table for an orientation. Only the classic look has one. */
export const loadTableTexture = (orientation: 'landscape' | 'portrait', small: boolean) =>
  Assets.load<Texture>(orientation === 'landscape' ? (small ? tableLandSm : tableLand) : small ? tablePortSm : tablePort);

/** The rendered chip strip, for the DOM tray as well. Null for the crystal look, which draws its chips. */
export const CHIP_STRIP_URL: string | null = isClassic ? chipsUrl : null;

/** One texture per chip value, cut from the rendered strip (same order as CHIP_VALUES). */
export async function loadChipTextures(): Promise<Record<ChipValue, Texture>> {
  const [strip]: Texture[] = Object.values(await Assets.load([{ src: chipsUrl, data: { autoGenerateMipmaps: true } }]));
  const size = strip.source.height;
  const chips = {} as Record<ChipValue, Texture>;
  CHIP_VALUES.forEach((value, i) => {
    chips[value] = new Texture({ source: strip.source, frame: new Rectangle(i * size, 0, size, size) });
  });
  return chips;
}

/** Load the rendered floor. Only the classic look has one. */
export const loadFloorTexture = (small: boolean) => Assets.load<Texture>(small ? floorSmUrl : floorUrl);
