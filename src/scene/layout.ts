// Screen layout for both orientations.
// Landscape: the table is a real perspective projection (a plane receding from the camera), so
// every bet spot is a quad, not a rectangle. Portrait: a flat vertical table, as mobile tables do.
// With a rendered table (classic look) the image is placed first and the spots come from the
// corners the Blender camera exported, so hit areas match the print to the pixel.
import type { BetKey, OutsideBet } from '../engine/rules';
import { TABLE_ART, WHEEL_ART, type TableArt } from './art';

/** A point in CSS pixels of the canvas. */
export interface Pt {
  x: number;
  y: number;
}
/** An axis-aligned rectangle in CSS pixels of the canvas. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Four corners, clockwise from top left. Bet spots are quads because the table is seen in perspective. */
export type Quad = [tl: Pt, tr: Pt, br: Pt, bl: Pt];

/** Where one bet spot is on screen. */
export interface Spot {
  quad: Quad;
  cx: number;
  cy: number;
  w: number; // on-screen width through the centre
  h: number; // on-screen height
  scale: number; // perspective scale at this depth (1 at the near edge)
  rotated: boolean; // label reads bottom-to-top
}

/** Everything the scene needs to place itself for one canvas size. All values are CSS pixels. */
export interface Layout {
  orientation: 'landscape' | 'portrait';
  perspective: boolean;
  width: number;
  height: number;
  play: Rect; // the area between the DOM top bar and the tray
  wheel: { cx: number; cy: number; r: number };
  wheelFocus: { cx: number; cy: number; r: number }; // where the wheel moves while spinning
  table: { quad: Quad; bounds: Rect; image?: Rect }; // image: where the rendered table is drawn
  spots: Map<BetKey, Spot>;
}

// Keep in sync with the CSS variables in styles.css.
export const CHROME = { top: 56, bottomLandscape: 104, bottomPortrait: 140 };

/** The wheel is drawn tilted toward the camera. Shared with Wheel.ts. */
export const WHEEL_TILT = 0.62;
/** Wheel proportions as multiples of the track radius `r`. */
export const WHEEL_RIM = 1.05; // outer rim radius / r
export const WHEEL_THICK = 0.14; // side wall height / r
const WHEEL_HEIGHT = WHEEL_RIM * 2 * WHEEL_TILT + WHEEL_THICK; // total height / r

const TW = 14; // table units: 0 · 12 number columns · 2:1
const TH = 4.24; // 3 number rows · dozens · outside bets
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// How far the rendered wheel reaches above and below its axis, in wheel radii.
const WHEEL_UP = (WHEEL_ART.base.ay * WHEEL_ART.base.h) / WHEEL_ART.base.pxPerUnit / 2;
const WHEEL_DOWN = ((1 - WHEEL_ART.base.ay) * WHEEL_ART.base.h) / WHEEL_ART.base.pxPerUnit / 2;
const RAIL_OVERLAP = 0.26; // the far rail hides the wheel's side wall and a sliver of rim, in radii

/** Bet spots of a rendered table drawn at `img`. Returns the outline of the printed grid. */
function artSpots(art: TableArt, img: Rect, spots: Map<BetKey, Spot>): Quad {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [key, s] of Object.entries(art.spots)) {
    const at = (i: number): Pt => ({ x: img.x + s.q[i * 2] * img.w, y: img.y + s.q[i * 2 + 1] * img.h });
    const quad: Quad = [at(0), at(1), at(2), at(3)];
    const w = (quad[1].x - quad[0].x + quad[2].x - quad[3].x) / 2;
    const h = (quad[3].y - quad[0].y + quad[2].y - quad[1].y) / 2;
    spots.set(key as BetKey, { quad, cx: img.x + s.c[0] * img.w, cy: img.y + s.c[1] * img.h, w, h, scale: 1, rotated: h > w * 1.5 });
    for (const p of quad) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}
const boundsOf = (q: Quad): Rect => ({ x: q[0].x, y: q[0].y, w: q[1].x - q[0].x, h: q[3].y - q[0].y });

/**
 * Work out where everything goes for a canvas of `width` × `height` CSS pixels.
 * Pure: the same size always gives the same layout, which is what the layout tests rely on.
 */
export function computeLayout(width: number, height: number): Layout {
  const orientation = width / height < 0.9 ? 'portrait' : 'landscape';
  const bottom = orientation === 'portrait' ? CHROME.bottomPortrait : CHROME.bottomLandscape;
  const play: Rect = { x: 0, y: CHROME.top, w: width, h: Math.max(200, height - CHROME.top - bottom) };
  const spots = new Map<BetKey, Spot>();

  // Rendered tables keep their proportions, so very short screens fall back to the drawn table.
  if (orientation === 'landscape' && TABLE_ART && play.h >= 420) {
    const art = TABLE_ART.landscape;
    // Like the reference: the table spans the screen and its near rail meets the tray.
    let imgW = Math.min(width * 1.04, 1760);
    let imgH = (imgW * art.h) / art.w;
    const maxVisible = play.h * 0.5;
    if (imgH * (art.near - art.far) > maxVisible) {
      imgH = maxVisible / (art.near - art.far);
      imgW = (imgH * art.w) / art.h;
    }
    const image: Rect = { x: (width - imgW) / 2, y: play.y + play.h + 5 - imgH * art.near, w: imgW, h: imgH };
    const quad = artSpots(art, image, spots);
    // The wheel stands on the floor behind the table, its foot hidden by the far rail.
    const farY = image.y + imgH * art.far;
    const wheelTop = play.y + 40; // clear of the status pill
    const r = clamp((farY - wheelTop) / (WHEEL_UP + WHEEL_DOWN - RAIL_OVERLAP), 70, Math.min(300, width * 0.26));
    const wheel = { cx: width / 2, cy: farY - (WHEEL_DOWN - RAIL_OVERLAP) * r, r };
    return {
      orientation,
      perspective: true,
      width,
      height,
      play,
      wheel,
      wheelFocus: wheel,
      table: { quad, bounds: boundsOf(quad), image },
      spots,
    };
  }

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
  // A rendered table keeps its proportions, so the wheel gives up some height to it.
  let r = Math.min(width * (TABLE_ART ? 0.26 : 0.35), 170);
  r = clamp(Math.min(r, (play.h - statusH - 18 - minTable) / WHEEL_HEIGHT), 64, 170);
  const wheelH = r * WHEEL_HEIGHT + (TABLE_ART ? 2 : 10);
  const tableTop = play.y + statusH + wheelH;
  const tableH = play.y + play.h - tableTop - (TABLE_ART ? 3 : 8);
  const wheelAt = { cx: width / 2, cy: play.y + statusH + WHEEL_RIM * r * WHEEL_TILT + 2, r };
  const focusR = Math.min(width * 0.45, (play.h * 0.62) / WHEEL_HEIGHT);
  const wheelFocus = { cx: width / 2, cy: play.y + play.h * 0.4, r: focusR };

  if (TABLE_ART) {
    // Top-down render, fitted whole into the space under the wheel.
    const art = TABLE_ART.portrait;
    const k = Math.min((width - 12) / art.w, tableH / art.h);
    const image: Rect = { x: (width - art.w * k) / 2, y: tableTop + (tableH - art.h * k) / 2, w: art.w * k, h: art.h * k };
    const quad = artSpots(art, image, spots);
    return {
      orientation,
      perspective: false,
      width,
      height,
      play,
      wheel: wheelAt,
      wheelFocus,
      table: { quad, bounds: boundsOf(quad), image },
      spots,
    };
  }
  const tableW = Math.min(width - 28, tableH * 0.9);
  const ux = tableW / 4.4;
  const uy = tableH / 14;
  const x0 = (width - tableW) / 2;
  const nx = x0 + ux * 1.4;

  const add = (key: BetKey, x: number, y: number, w: number, h: number, rotated = false) => {
    spots.set(key, {
      quad: [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
      cx: x + w / 2,
      cy: y + h / 2,
      w,
      h,
      scale: 1,
      rotated,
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
    { x: x0, y: tableTop },
    { x: x0 + tableW, y: tableTop },
    { x: x0 + tableW, y: tableTop + tableH },
    { x: x0, y: tableTop + tableH },
  ];
  return { orientation, perspective: false, width, height, play, wheel: wheelAt, wheelFocus, table: { quad, bounds }, spots };
}

/** Flatten points to `[x0, y0, x1, y1, …]`, the form `Graphics.poly` and `Polygon` take. */
export const flat = (q: readonly Pt[]) => q.flatMap((p) => [p.x, p.y]);

/** Shrink a quad toward its centre by `px` (approximate, fine for small insets). */
export function inset(q: Quad, px: number): Quad {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map((p) => {
    const dx = cx - p.x,
      dy = cy - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * px * 1.4, y: p.y + (dy / len) * px * 1.4 };
  }) as Quad;
}
