// Pre-rendered wheel sprites (Blender, see /blender). Two sizes: phones and Lite mode take the
// half-size set, which is less than half the download and a quarter of the GPU memory.
import { Assets, type Texture } from 'pixi.js';
import baseUrl from '../../assets/wheel/base.webp';
import baseSmUrl from '../../assets/wheel/base-sm.webp';
import rotorUrl from '../../assets/wheel/rotor.webp';
import rotorSmUrl from '../../assets/wheel/rotor-sm.webp';
import turretUrl from '../../assets/wheel/turret.webp';
import turretSmUrl from '../../assets/wheel/turret-sm.webp';

/** Framing of each render: full-size pixel dimensions, where the wheel axis sits, and scale. */
export const WHEEL_RENDER = {
  base: { w: 1064, h: 752, ax: 0.5, ay: 0.4787234, pxPerUnit: 250.43478 },
  turret: { w: 176, h: 212, ax: 0.5, ay: 0.9056604, pxPerUnit: 250.43478 },
  rotor: { w: 832, h: 832, ax: 0.5, ay: 0.5, pxPerUnit: 252.12121 },
} as const;

export interface WheelTextures { base: Texture; rotor: Texture; turret: Texture }

export async function loadWheelTextures(small: boolean): Promise<WheelTextures> {
  const urls = small ? [baseSmUrl, rotorSmUrl, turretSmUrl] : [baseUrl, rotorUrl, turretUrl];
  const res = await Assets.load<Texture>(urls);
  return { base: res[urls[0]], rotor: res[urls[1]], turret: res[urls[2]] };
}
