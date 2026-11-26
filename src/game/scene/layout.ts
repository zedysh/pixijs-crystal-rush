// Screen layout for both orientations. Landscape is the classic horizontal felt; portrait turns
// the table vertical with upright labels, as mobile live tables do.
import type { BetKey, OutsideBet } from '../constants';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout {
  orientation: 'landscape' | 'portrait';
  width: number;
  height: number;
  play: Rect; // the area between the DOM top bar and bottom bar
  wheel: { cx: number; cy: number; r: number };
  wheelFocus: { cx: number; cy: number; r: number }; // where the wheel moves while spinning
  table: Rect;
  spots: Map<BetKey, Rect>;
  /** label rotation per spot (portrait side columns read bottom-to-top) */
  rotated: Set<BetKey>;
}

// Keep in sync with the CSS variables in styles.css.
export const CHROME = {
  top: 56,
  bottomLandscape: 92,
  bottomPortrait: 148,
};

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

export function computeLayout(width: number, height: number): Layout {
  const orientation = width / height < 0.9 ? 'portrait' : 'landscape';
  const bottom = orientation === 'portrait' ? CHROME.bottomPortrait : CHROME.bottomLandscape;
  const play = r(0, CHROME.top, width, Math.max(200, height - CHROME.top - bottom));
  const spots = new Map<BetKey, Rect>();
  const rotated = new Set<BetKey>();
  const pad = Math.max(12, Math.min(width, height) * 0.025);

  if (orientation === 'landscape') {
    // 14 units wide (0 · 12 number columns · 2:1), 4.24 units tall (3 rows · dozens · outside).
    const tableW = Math.min(width - pad * 2, 1180);
    const ux = tableW / 14;
    const uy = Math.min(ux * 0.88, (play.h * 0.5) / 4.24);
    const tableH = uy * 4.24;
    const x0 = (width - tableW) / 2;
    const y0 = play.y + play.h - tableH - pad * 0.6;

    spots.set('n:0', r(x0, y0, ux, uy * 3));
    for (let n = 1; n <= 36; n++) {
      const col = Math.ceil(n / 3) - 1;
      const row = 2 - ((n - 1) % 3);
      spots.set(`n:${n}`, r(x0 + ux * (1 + col), y0 + uy * row, ux, uy));
    }
    (['c3', 'c2', 'c1'] as const).forEach((k, i) => spots.set(k, r(x0 + ux * 13, y0 + uy * i, ux, uy)));
    (['d1', 'd2', 'd3'] as const).forEach((k, i) => spots.set(k, r(x0 + ux * (1 + 4 * i), y0 + uy * 3, ux * 4, uy * 0.62)));
    (['low', 'even', 'red', 'black', 'odd', 'high'] as OutsideBet[]).forEach((k, i) =>
      spots.set(k, r(x0 + ux * (1 + 2 * i), y0 + uy * 3.62, ux * 2, uy * 0.62)),
    );

    const wheelTop = play.y + 46; // clear of the status pill
    const wheelBottom = y0 - pad * 0.8;
    const wr = Math.max(60, Math.min((wheelBottom - wheelTop) / 2, 260));
    const wheel = { cx: width / 2, cy: (wheelTop + wheelBottom) / 2, r: wr };
    return { orientation, width, height, play, wheel, wheelFocus: wheel, table: r(x0, y0, tableW, tableH), spots, rotated };
  }

  // Portrait: 4.4 units wide (outside 0.7 · dozens 0.7 · 3 number columns), 14 rows tall.
  const statusH = 44; // the DOM status pill sits on top of the wheel area
  const wheelH = Math.min(Math.max(play.h * 0.3, 160), 270);
  const tableTop = play.y + wheelH;
  const tableH = play.h - wheelH - pad * 0.5;
  const tableW = Math.min(width - pad * 2, tableH * 0.62);
  const ux = tableW / 4.4;
  const uy = tableH / 14;
  const x0 = (width - tableW) / 2;
  const y0 = tableTop;
  const nx = x0 + ux * 1.4;

  spots.set('n:0', r(nx, y0, ux * 3, uy));
  for (let n = 1; n <= 36; n++) {
    const row = Math.ceil(n / 3) - 1;
    const col = (n - 1) % 3;
    spots.set(`n:${n}`, r(nx + ux * col, y0 + uy * (1 + row), ux, uy));
  }
  (['c1', 'c2', 'c3'] as const).forEach((k, i) => spots.set(k, r(nx + ux * i, y0 + uy * 13, ux, uy)));
  (['d1', 'd2', 'd3'] as const).forEach((k, i) => {
    spots.set(k, r(x0 + ux * 0.7, y0 + uy * (1 + 4 * i), ux * 0.7, uy * 4));
    rotated.add(k);
  });
  (['low', 'even', 'red', 'black', 'odd', 'high'] as OutsideBet[]).forEach((k, i) => {
    spots.set(k, r(x0, y0 + uy * (1 + 2 * i), ux * 0.7, uy * 2));
    rotated.add(k);
  });

  const wr = Math.max(56, Math.min((wheelH - statusH) / 2 - 6, width * 0.42));
  const wheel = { cx: width / 2, cy: play.y + statusH + (wheelH - statusH) / 2, r: wr };
  const focusR = Math.min(width * 0.44, play.h * 0.36);
  const wheelFocus = { cx: width / 2, cy: play.y + play.h * 0.42, r: focusR };
  return { orientation, width, height, play, wheel, wheelFocus, table: r(x0, y0, tableW, tableH), spots, rotated };
}

export const centerOf = (rc: Rect) => ({ x: rc.x + rc.w / 2, y: rc.y + rc.h / 2 });
