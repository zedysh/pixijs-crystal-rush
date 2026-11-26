// The betting table: one interactive Graphics per bet spot, chip stacks, hover coverage,
// crystal strike plates and result highlights. Rebuilt on resize, never per frame.
import { BitmapText, Container, FillGradient, Graphics, Sprite, Text, type FederatedPointerEvent } from 'pixi.js';
import gsap from 'gsap';
import {
  type BetKey, type Bets, OUTSIDE_LABELS, PALETTE, type OutsideBet, colorOf, coveredNumbers,
} from '../constants';
import type { Strike } from '../protocol';
import { type Layout, type Rect, centerOf } from './layout';
import { BITMAP_FONT, FONT_DISPLAY, FONT_UI, type GameTextures, chipFor, formatShort } from './textures';

interface Spot { key: BetKey; rect: Rect; bg: Graphics; hover: Graphics }
interface Stack { root: Container; chip: Sprite; label: BitmapText; amount: number }

export class Table extends Container {
  private felt = new Graphics();
  private spotsLayer = new Container();
  private coverLayer = new Container();
  readonly chipLayer = new Container();
  readonly plateLayer = new Container();
  private resultLayer = new Container();
  private spots = new Map<BetKey, Spot>();
  private stacks = new Map<BetKey, Stack>();
  private plates = new Map<number, Container>();
  private layout!: Layout;
  private betsOpen = true;
  onSpotTap?: (key: BetKey, global: { x: number; y: number }) => void;

  constructor(private textures: GameTextures) {
    super();
    this.addChild(this.felt, this.spotsLayer, this.coverLayer, this.resultLayer, this.chipLayer, this.plateLayer);
    this.coverLayer.eventMode = 'none';
    this.chipLayer.eventMode = 'none';
    this.plateLayer.eventMode = 'none';
    this.resultLayer.eventMode = 'none';
  }

  build(layout: Layout, bets: Bets, strikes: Strike[]) {
    this.layout = layout;
    for (const layer of [this.spotsLayer, this.coverLayer, this.chipLayer, this.plateLayer, this.resultLayer]) {
      layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    }
    this.spots.clear();
    this.stacks.clear();
    this.plates.clear();

    const t = layout.table;
    const feltFill = new FillGradient({
      end: { x: 0, y: 1 },
      colorStops: [{ offset: 0, color: 0x30205a }, { offset: 1, color: PALETTE.feltDeep }],
    });
    this.felt.clear()
      .roundRect(t.x - 8, t.y - 8, t.w + 16, t.h + 16, 14).fill({ color: 0x000000, alpha: 0.28 })
      .roundRect(t.x - 4, t.y - 4, t.w + 8, t.h + 8, 12).fill(feltFill).stroke({ width: 1.5, color: PALETTE.champagne, alpha: 0.35 });

    for (const [key, rect] of layout.spots) this.addSpot(key, rect, layout.rotated.has(key));
    this.setBets(bets, false);
    strikes.forEach((s) => this.addPlate(s, false));
  }

  private addSpot(key: BetKey, rect: Rect, rotated: boolean) {
    const inset = 1.5;
    const isNumber = key.startsWith('n:');
    const n = isNumber ? Number(key.slice(2)) : -1;
    const bg = new Graphics();
    const fillColor = isNumber
      ? colorOf(n) === 'red' ? PALETTE.ruby : colorOf(n) === 'green' ? PALETTE.jade : PALETTE.onyx
      : PALETTE.felt;
    const radius = Math.min(rect.w, rect.h) * 0.12;
    bg.roundRect(rect.x + inset, rect.y + inset, rect.w - inset * 2, rect.h - inset * 2, radius)
      .fill({ color: fillColor, alpha: isNumber ? 0.92 : 0.6 })
      .stroke({ width: 1, color: PALETTE.line, alpha: 0.9 });
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    bg.on('pointertap', (e: FederatedPointerEvent) => {
      if (!this.betsOpen || e.button > 0) return;
      this.onSpotTap?.(key, { x: e.global.x, y: e.global.y });
    });
    bg.on('pointerover', () => this.showCoverage(key, true));
    bg.on('pointerout', () => this.showCoverage(key, false));
    this.spotsLayer.addChild(bg);

    const minSide = Math.min(rect.w, rect.h);
    const c = centerOf(rect);
    if (key === 'red' || key === 'black') {
      // Classic diamonds instead of words.
      const dw = Math.min(rect.w, rect.h * 2) * 0.32, dh = Math.min(rect.h, rect.w) * 0.32;
      const d = new Graphics();
      const pts = rotated ? [0, -dw, dh, 0, 0, dw, -dh, 0] : [-dw, 0, 0, -dh, dw, 0, 0, dh];
      d.poly(pts).fill(key === 'red' ? PALETTE.ruby : 0x0d0819).stroke({ width: 1.4, color: PALETTE.quartz, alpha: key === 'red' ? 0.5 : 0.85 });
      d.position.set(c.x, c.y);
      d.eventMode = 'none';
      this.spotsLayer.addChild(d);
    } else {
      const label = isNumber ? String(n) : OUTSIDE_LABELS[key as OutsideBet];
      const size = isNumber ? minSide * 0.36 : Math.min(minSide * 0.36, (rotated ? rect.h : rect.w) * 0.16);
      const txt = new Text({
        text: label,
        style: {
          fontFamily: isNumber ? FONT_DISPLAY : FONT_UI,
          fontWeight: isNumber ? '600' : '700',
          fontSize: Math.max(10, size),
          fill: PALETTE.quartz,
          letterSpacing: isNumber ? 0 : 0.5,
        },
        resolution: 2,
      });
      txt.anchor.set(0.5);
      txt.position.set(c.x, c.y);
      if (rotated) txt.rotation = -Math.PI / 2;
      txt.eventMode = 'none';
      this.spotsLayer.addChild(txt);
    }

    const hover = new Graphics()
      .roundRect(rect.x + inset, rect.y + inset, rect.w - inset * 2, rect.h - inset * 2, radius)
      .fill({ color: 0xffffff, alpha: 0.16 })
      .stroke({ width: 2, color: PALETTE.shard, alpha: 0.9 });
    hover.alpha = 0;
    this.coverLayer.addChild(hover);
    this.spots.set(key, { key, rect, bg, hover });
  }

  /** Hovering an outside bet lights every number it covers. */
  private showCoverage(key: BetKey, on: boolean) {
    if (!this.betsOpen && on) return;
    const keys: BetKey[] = key.startsWith('n:') ? [key] : [key, ...coveredNumbers(key).map((n) => `n:${n}` as BetKey)];
    for (const k of keys) {
      const s = this.spots.get(k);
      if (s) gsap.to(s.hover, { alpha: on ? 1 : 0, duration: on ? 0.08 : 0.2, overwrite: true });
    }
  }

  setInteractive(on: boolean) {
    this.betsOpen = on;
    if (!on) for (const s of this.spots.values()) gsap.to(s.hover, { alpha: 0, duration: 0.15, overwrite: true });
  }

  /** Point on screen where a spot's chip sits. */
  chipAnchor(key: BetKey) {
    const s = this.spots.get(key);
    return s ? centerOf(s.rect) : null;
  }

  private chipSize(rect: Rect) {
    return Math.min(rect.w, rect.h, 56) * 0.78;
  }

  /** Sync chip stacks to the bet map. `pop` animates changed stacks. */
  setBets(bets: Bets, pop = true) {
    for (const [key, stack] of this.stacks) {
      if (!bets[key]) {
        gsap.killTweensOf(stack.root.scale);
        stack.root.destroy({ children: true });
        this.stacks.delete(key);
      }
    }
    for (const [key, amount] of Object.entries(bets) as [BetKey, number][]) {
      const spot = this.spots.get(key);
      if (!spot || !amount) continue;
      let stack = this.stacks.get(key);
      if (!stack) {
        const root = new Container();
        const chip = new Sprite(this.textures.chips[chipFor(amount)]);
        chip.anchor.set(0.5);
        const label = new BitmapText({ text: '', style: { fontFamily: BITMAP_FONT, fontSize: 14 } });
        label.anchor.set(0.5);
        root.addChild(chip, label);
        const c = centerOf(spot.rect);
        root.position.set(c.x, c.y);
        this.chipLayer.addChild(root);
        stack = { root, chip, label, amount: 0 };
        this.stacks.set(key, stack);
      }
      if (stack.amount === amount) continue;
      const size = this.chipSize(spot.rect);
      stack.chip.texture = this.textures.chips[chipFor(amount)];
      stack.chip.setSize(size);
      // The chip art shows its own denomination; a mixed stack shows the total in a badge.
      const plain = [0.5, 1, 5, 25, 100].includes(amount);
      stack.label.visible = !plain;
      stack.label.text = formatShort(amount);
      stack.label.style.fontSize = size * 0.34;
      stack.label.tint = 0xffffff;
      stack.label.position.set(0, -size * 0.62);
      stack.amount = amount;
      if (pop) {
        gsap.fromTo(stack.root.scale, { x: 1.28, y: 1.28 }, { x: 1, y: 1, duration: 0.28, ease: 'back.out(3)', overwrite: true });
      }
    }
  }

  /** Winning stacks glow and stay; losing stacks are swept off the felt. */
  resolveChips(winning: Set<string>) {
    for (const [key, stack] of this.stacks) {
      if (winning.has(key)) {
        gsap.to(stack.root.scale, { x: 1.18, y: 1.18, duration: 0.35, yoyo: true, repeat: 3, ease: 'sine.inOut' });
      } else {
        gsap.to(stack.root, { alpha: 0, y: stack.root.y - 26, duration: 0.45, delay: 0.25 + Math.random() * 0.2, ease: 'power2.in' });
      }
    }
  }

  /** Place a strike plate on a number. Returns the screen point it landed on. */
  addPlate(strike: Strike, animate = true) {
    const spot = this.spots.get(`n:${strike.number}`);
    if (!spot) return null;
    const c = centerOf(spot.rect);
    const s = Math.min(spot.rect.w, spot.rect.h) * 0.6;
    const plate = new Container();
    plate.position.set(c.x, c.y);
    const shard = new FillGradient({
      end: { x: 0.2, y: 1 },
      colorStops: [{ offset: 0, color: 0xe9fffc }, { offset: 0.45, color: PALETTE.shard }, { offset: 1, color: 0x7a5cff }],
    });
    const g = new Graphics();
    g.regularPoly(0, 0, s, 6, 0).fill({ color: PALETTE.shard, alpha: 0.25 });
    g.regularPoly(0, 0, s * 0.82, 6, 0).fill(shard).stroke({ width: 1.5, color: 0xffffff, alpha: 0.95 });
    // facet lines
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      g.moveTo(Math.cos(a) * s * 0.82 * 0.866, Math.sin(a) * s * 0.82 * 0.866)
        .lineTo(-Math.cos(a) * s * 0.82 * 0.866, -Math.sin(a) * s * 0.82 * 0.866)
        .stroke({ width: 1, color: 0xffffff, alpha: 0.35 });
    }
    const label = new BitmapText({ text: `${strike.mult}×`, style: { fontFamily: BITMAP_FONT, fontSize: s * 0.52 } });
    label.tint = 0x1b0f33;
    label.anchor.set(0.5);
    const num = new BitmapText({ text: String(strike.number), style: { fontFamily: BITMAP_FONT, fontSize: s * 0.34 } });
    num.anchor.set(0.5);
    num.tint = PALETTE.quartz;
    num.position.set(0, s * 0.98);
    plate.addChild(g, label);
    if (spot.rect.h > s * 2.2) plate.addChild(num);
    this.plateLayer.addChild(plate);
    this.plates.set(strike.number, plate);
    this.tuckChip(strike.number, animate);
    if (animate) {
      plate.scale.set(0.2);
      plate.alpha = 0;
      gsap.to(plate, { alpha: 1, duration: 0.08 });
      gsap.to(plate.scale, { x: 1, y: 1, duration: 0.42, ease: 'back.out(2.6)' });
      gsap.fromTo(g, { rotation: -0.5 }, { rotation: 0, duration: 0.5, ease: 'power3.out' });
    }
    return this.toGlobal(c);
  }

  /** A bet under a strike plate moves to the cell corner so both stay readable. */
  private tuckChip(n: number, animate: boolean) {
    const stack = this.stacks.get(`n:${n}`);
    const spot = this.spots.get(`n:${n}`);
    if (!stack || !spot) return;
    const r = spot.rect;
    const to = { x: r.x + r.w * 0.8, y: r.y + r.h * 0.78 };
    if (animate) {
      gsap.to(stack.root, { x: to.x, y: to.y, duration: 0.35, ease: 'power2.out', delay: 0.2 });
      gsap.to(stack.root.scale, { x: 0.62, y: 0.62, duration: 0.35, ease: 'power2.out', delay: 0.2 });
    } else {
      stack.root.position.set(to.x, to.y);
      stack.root.scale.set(0.62);
    }
  }

  clearRound() {
    for (const layer of [this.plateLayer, this.resultLayer]) {
      layer.children.forEach((c) => gsap.killTweensOf(c));
      layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    }
    this.plates.clear();
    for (const [key, s] of this.stacks) {
      const spot = this.spots.get(key);
      if (spot) s.root.position.set(spot.rect.x + spot.rect.w / 2, spot.rect.y + spot.rect.h / 2);
      s.root.scale.set(1);
      s.root.alpha = 1;
    }
  }

  /** Pulse the winning number and every outside spot it pays. */
  showResult(number: number) {
    const keys: BetKey[] = [`n:${number}`];
    if (number !== 0) {
      for (const k of ['red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3'] as OutsideBet[]) {
        if (coveredNumbers(k).includes(number)) keys.push(k);
      }
    }
    keys.forEach((k, i) => {
      const spot = this.spots.get(k);
      if (!spot) return;
      const r = spot.rect;
      const main = i === 0;
      const ring = new Graphics()
        .roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, Math.min(r.w, r.h) * 0.12)
        .fill({ color: PALETTE.champagne, alpha: main ? 0.35 : 0.14 })
        .stroke({ width: main ? 3 : 1.5, color: PALETTE.champagne, alpha: 1 });
      this.resultLayer.addChild(ring);
      ring.alpha = 0;
      gsap.to(ring, { alpha: 1, duration: 0.18, delay: main ? 0 : 0.15 + i * 0.03 });
      if (main) gsap.to(ring, { alpha: 0.45, duration: 0.5, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 0.2 });
    });
    // lift the plate of a struck winner above everything
    const plate = this.plates.get(number);
    if (plate) gsap.to(plate.scale, { x: 1.35, y: 1.35, duration: 0.5, ease: 'back.out(2)', yoyo: true, repeat: 1 });
  }

  spotRect(key: BetKey) { return this.spots.get(key)?.rect ?? null; }
  get currentLayout() { return this.layout; }
}
