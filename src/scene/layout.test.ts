import { describe, expect, it } from 'vitest';
import { OUTSIDE_BETS, type BetKey } from '../engine/rules';
import { computeLayout } from './layout';

const SCREENS: [name: string, width: number, height: number][] = [
  ['small phone', 360, 640],
  ['phone', 390, 844],
  ['tall phone', 430, 932],
  ['phone on its side', 844, 390],
  ['tablet', 820, 1180],
  ['tablet on its side', 1180, 820],
  ['laptop', 1440, 900],
  ['desktop', 1920, 1080],
  ['ultrawide', 2560, 1080],
];

const ALL_SPOTS: BetKey[] = [...OUTSIDE_BETS, ...Array.from({ length: 37 }, (_, n) => `n:${n}` as BetKey)];

describe('computeLayout', () => {
  it.each(SCREENS)('%s: puts all 49 bet spots on screen', (_name, width, height) => {
    const layout = computeLayout(width, height);
    expect([...layout.spots.keys()].sort()).toEqual([...ALL_SPOTS].sort());
    for (const [key, spot] of layout.spots) {
      expect(spot.cx, key).toBeGreaterThanOrEqual(0);
      expect(spot.cx, key).toBeLessThanOrEqual(width);
      expect(spot.cy, key).toBeGreaterThanOrEqual(0);
      expect(spot.cy, key).toBeLessThanOrEqual(height);
      expect(spot.w > 0 && spot.h > 0, key).toBe(true);
    }
  });

  it.each(SCREENS)('%s: keeps the wheel inside the canvas, with a real size', (_name, width, height) => {
    const { wheel } = computeLayout(width, height);
    expect(wheel.r).toBeGreaterThan(30);
    expect(wheel.cx - wheel.r).toBeGreaterThanOrEqual(-1);
    expect(wheel.cx + wheel.r).toBeLessThanOrEqual(width + 1);
  });

  it('uses the upright table on a portrait screen and the perspective one on a wide screen', () => {
    expect(computeLayout(390, 844).orientation).toBe('portrait');
    expect(computeLayout(1440, 900).orientation).toBe('landscape');
  });

  it('is a pure function: same size, same layout', () => {
    expect(computeLayout(1440, 900)).toEqual(computeLayout(1440, 900));
  });
});
