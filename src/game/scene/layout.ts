// Screen layout for both orientations.
// Landscape: the table is a real perspective projection (a plane receding from the camera), so
// every bet spot is a quad, not a rectangle. Portrait: a flat vertical table, as mobile tables do.
import type { BetKey, OutsideBet } from '../constants';

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
export type Quad = [tl: Pt, tr: Pt, br: Pt, bl: Pt];

export interface Spot {
  quad: Quad;
  cx: number;
  cy: number;
  w: number; // on-screen width through the centre
  h: number; // on-screen height
  scale: number; // perspective scale at this depth (1 at the near edge)
  rotated: boolean; // label reads bottom-to-top
}

export interface Layout {
  orientation: 'landscape' | 'portrait';
  perspective: boolean;
  width: number;
  height: number;
  play: Rect; // the area between the DOM top bar and the tray
  wheel: { cx: number; cy: number; r: number };
  wheelFocus: { cx: number; cy: number; r: number }; // where the wheel moves while spinning
  table: { quad: Quad; bounds: Rect };
  spots: Map<BetKey, Spot>;
}

// Keep in sync with the CSS variables in styles.css.
export const CHROME = { top: 56, bottomLandscape: 104, bottomPortrait: 140 };

/** The wheel is drawn tilted toward the camera. Shared with Wheel.ts. */
export const WHEEL_TILT = 0.62;
export const WHEEL_RIM = 1.05; // outer rim radius / r
export const WHEEL_THICK = 0.14; // side wall height / r
const WHEEL_HEIGHT = WHEEL_RIM * 2 * WHEEL_TILT + WHEEL_THICK; // total height / r

const TW = 14; // table units: 0 · 12 number columns · 2:1
const TH = 4.24; // 3 number rows · dozens · outside bets
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function computeLayout(width: number, height: number): Layout {
  const orientation = width / height < 0.9 ? 'portrait' : 'landscape';
  const bottom = orientation === 'portrait' ? CHROME.bottomPortrait : CHROME.bottomLandscape;
  const play: Rect = { x: 0, y: CHROME.top, w: width, h: Math.max(200, height - CHROME.top - bottom) };
  const spots = new Map<BetKey, Spot>();

  if (orientation === 'landscape') {
    const pad = clamp(width * 0.02, 14, 28);
    const rail = 16;
    const Wb = Math.min(width - pad * 2 - rail * 2.4, 1260); // near edge
    const Wt = Wb * 0.86; // far edge
    const H = Math.min(play.h * 0.5, Wb * 0.31);
    const yBottom = play.y + play.h - rail - 10;
    const yTop = yBottom - H;
    const cx = width / 2;

    // Perspective: screen scale is 1/z and z is linear in table depth, so width is the harmonic
    // blend of the two edges and screen-y is linear in width.
    const widthAt = (d: number) => 1 / ((1 - d) / Wt + d / Wb);
    const project = (tx: number, ty: number): Pt => {
      const w = widthAt(ty / TH);
      return { x: cx + (tx / TW - 0.5) * w, y: yTop + (H * (w - Wt)) / (Wb - Wt) };
    };
    const add = (key: BetKey, tx: number, ty: number, tw: number, th: number) => {
      const quad: Quad = [project(tx, ty), project(tx + tw, ty), project(tx + tw, ty + th), project(tx, ty + th)];
      const c = project(tx + tw / 2, ty + th / 2);
      const wMid = widthAt((ty + th / 2) / TH);
      spots.set(key, { quad, cx: c.x, cy: c.y, w: (tw / TW) * wMid, h: quad[3].y - quad[0].y, scale: wMid / Wb, rotated: false });
    };

    add('n:0', 0, 0, 1, 3);
    for (let n = 1; n <= 36; n++) add(`n:${n}`, 1 + (Math.ceil(n / 3) - 1), 2 - ((n - 1) % 3), 1, 1);
    (['c3', 'c2', 'c1'] as const).forEach((k, i) => add(k, 13, i, 1, 1));
    (['d1', 'd2', 'd3'] as const).forEach((k, i) => add(k, 1 + 4 * i, 3, 4, 0.62));
    (['low', 'even', 'red', 'black', 'odd', 'high'] as OutsideBet[]).forEach((k, i) => add(k, 1 + 2 * i, 3.62, 2, 0.62));

    const quad: Quad = [project(0, 0), project(TW, 0), project(TW, TH), project(0, TH)];
    const bounds: Rect = { x: quad[3].x, y: yTop, w: Wb, h: H };

    // The wheel stands behind the table; part of its side wall hides behind the far rail.
    const wheelTop = play.y + 50; // clear of the status pill
    const avail = yTop - rail - 2 - wheelTop;
    const r = clamp(avail / (WHEEL_RIM * 2 * WHEEL_TILT + WHEEL_THICK * 0.35), 70, Math.min(300, width * 0.3));
    const wheel = { cx, cy: wheelTop + WHEEL_RIM * r * WHEEL_TILT, r };
    return { orientation, perspective: true, width, height, play, wheel, wheelFocus: wheel, table: { quad, bounds }, spots };
  }

  // Portrait: 4.4 units wide (outside 0.7 · dozens 0.7 · 3 number columns), 14 rows tall.
  const statusH = 46;
  const minTable = 14 * 26;
  let r = Math.min(width * 0.35, 170);
  r = clamp(Math.min(r, (play.h - statusH - 18 - minTable) / WHEEL_HEIGHT), 64, 170);
  const wheelH = r * WHEEL_HEIGHT + 10;
  const tableTop = play.y + statusH + wheelH;
  const tableH = play.y + play.h - tableTop - 8;
  const tableW = Math.min(width - 28, tableH * 0.9);
  const ux = tableW / 4.4;
  const uy = tableH / 14;
  const x0 = (width - tableW) / 2;
  const nx = x0 + ux * 1.4;

  const add = (key: BetKey, x: number, y: number, w: number, h: number, rotated = false) => {
    spots.set(key, {
      quad: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
      cx: x + w / 2, cy: y + h / 2, w, h, scale: 1, rotated,
    });
  };
  add('n:0', nx, tableTop, ux * 3, uy);
  for (let n = 1; n <= 36; n++) add(`n:${n}`, nx + ux * ((n - 1) % 3), tableTop + uy * Math.ceil(n / 3), ux, uy);
  (['c1', 'c2', 'c3'] as const).forEach((k, i) => add(k, nx + ux * i, tableTop + uy * 13, ux, uy));
  (['d1', 'd2', 'd3'] as const).forEach((k, i) => add(k, x0 + ux * 0.7, tableTop + uy * (1 + 4 * i), ux * 0.7, uy * 4, true));
  (['low', 'even', 'red', 'black', 'odd', 'high'] as OutsideBet[]).forEach((k, i) =>
    add(k, x0, tableTop + uy * (1 + 2 * i), ux * 0.7, uy * 2, true),
  );

  const bounds: Rect = { x: x0, y: tableTop, w: tableW, h: tableH };
  const quad: Quad = [
    { x: x0, y: tableTop }, { x: x0 + tableW, y: tableTop },
    { x: x0 + tableW, y: tableTop + tableH }, { x: x0, y: tableTop + tableH },
  ];
  const wheel = { cx: width / 2, cy: play.y + statusH + WHEEL_RIM * r * WHEEL_TILT + 2, r };
  const focusR = Math.min(width * 0.45, (play.h * 0.62) / WHEEL_HEIGHT);
  const wheelFocus = { cx: width / 2, cy: play.y + play.h * 0.4, r: focusR };
  return { orientation, perspective: false, width, height, play, wheel, wheelFocus, table: { quad, bounds }, spots };
}

export const flat = (q: readonly Pt[]) => q.flatMap((p) => [p.x, p.y]);

/** Shrink a quad toward its centre by `px` (approximate, fine for small insets). */
export function inset(q: Quad, px: number): Quad {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map((p) => {
    const dx = cx - p.x, dy = cy - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * px * 1.4, y: p.y + (dy / len) * px * 1.4 };
  }) as Quad;
}
