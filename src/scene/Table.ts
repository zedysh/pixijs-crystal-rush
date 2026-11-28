// The betting table: lacquered rail, felt, printed layout, one hit polygon per bet spot,
// stacked chips, hover coverage, crystal strike plates and result highlights.
// Rebuilt on resize, never per frame. Works for both the perspective and the flat layout.
// The cloth is either one rendered sprite (classic look) or drawn here with Graphics; the hit
// areas, chips and highlights are the same code in both cases.
import { BitmapText, Container, FillGradient, Graphics, Polygon, Sprite, Text, type FederatedPointerEvent, type Texture } from 'pixi.js';
import gsap from 'gsap';
import { type BetKey, type Bets, CHIP_VALUES, OUTSIDE_LABELS, type OutsideBet, colorOf, coveredNumbers } from '../engine/rules';
import { formatChip } from '../engine/money';
import { PALETTE, THEME } from './theme';
import type { Strike } from '../engine/protocol';
import { type Layout, type Pt, type Spot, flat, inset } from './layout';
import { BITMAP_FONT, FONT_UI, type GameTextures, chipFor } from './textures';

interface SpotView {
  key: BetKey;
  spot: Spot;
  hover: Graphics;
}
interface Stack {
  root: Container;
  body: Container;
  badge: Container;
  /** The pill behind the badge label; redrawn when the amount changes width. */
  badgeBg: Graphics;
  label: BitmapText;
  amount: number;
}

const MAX_LAYERS = 5;

/**
 * The betting table: the cloth (a render or drawn), one hit area per bet spot, chip stacks, multiplier plates and the result marker.
 * It is rebuilt from a `Layout` on every resize; amounts are whole cents.
 */
export class Table extends Container {
  // Rail, felt, printed layout and labels never change between resizes, so they are flattened
  // into one texture: one quad per frame instead of hundreds of shapes and a dozen texts.
  private still = new Container();
  private artSprite = new Sprite();
  private art: Partial<Record<Layout['orientation'], Texture>> = {};
  private rendered = false; // the cloth on screen is the render, not the drawn one
  private surface = new Graphics();
  private print = new Graphics();
  private labels = new Container();
  /** Set by the scene to the renderer resolution so the cached layout stays sharp. */
  cacheResolution = 1;
  private hitLayer = new Container();
  private coverLayer = new Container();
  readonly chipLayer = new Container();
  readonly plateLayer = new Container();
  private resultLayer = new Container();
  private views = new Map<BetKey, SpotView>();
  private stacks = new Map<BetKey, Stack>();
  private plates = new Map<number, Container>();
  private layout!: Layout;
  private betsOpen = true;
  onSpotTap?: (key: BetKey, global: { x: number; y: number }) => void;

  constructor(private textures: GameTextures) {
    super();
    this.chipLayer.sortableChildren = true;
    this.still.addChild(this.surface, this.print, this.labels);
    this.addChild(this.artSprite, this.still, this.hitLayer, this.coverLayer, this.resultLayer, this.chipLayer, this.plateLayer);
    for (const layer of [this.artSprite, this.still, this.coverLayer, this.chipLayer, this.plateLayer, this.resultLayer]) {
      layer.eventMode = 'none';
      layer.interactiveChildren = false;
    }
  }

  /** Hand over a rendered table. It shows from the next build() for that orientation. */
  setArt(orientation: Layout['orientation'], texture: Texture) {
    this.art[orientation] = texture;
  }

  /** Rebuild everything for a new layout, then restore the current bets and strikes on top. */
  build(layout: Layout, bets: Bets, strikes: Strike[]) {
    this.layout = layout;
    for (const layer of [this.labels, this.hitLayer, this.coverLayer, this.chipLayer, this.plateLayer, this.resultLayer]) {
      layer.children.forEach((c) => gsap.killTweensOf(c));
      layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    }
    this.views.clear();
    this.stacks.clear();
    this.plates.clear();

    const image = layout.table.image;
    const texture = image ? this.art[layout.orientation] : undefined;
    this.rendered = !!texture;
    this.artSprite.visible = this.rendered;
    this.still.visible = !this.rendered;
    this.print.clear();
    if (texture && image) {
      this.artSprite.texture = texture;
      this.artSprite.position.set(image.x, image.y);
      this.artSprite.setSize(image.w, image.h);
    } else {
      this.drawSurface(layout);
    }
    for (const [key, spot] of layout.spots) this.addSpot(key, spot);
    if (!this.rendered) {
      this.still.cacheAsTexture({ resolution: this.cacheResolution, antialias: true });
      this.still.updateCacheTexture();
    }
    this.setBets(bets, false);
    strikes.forEach((s) => this.addPlate(s, false));
  }

  /** Rail, felt and the soft light that falls on it. */
  private drawSurface(layout: Layout) {
    const T = THEME;
    const q = layout.table.quad;
    const grow = (side: number, top: number, bottom: number, skew = 1.12): Pt[] => [
      { x: q[0].x - side, y: q[0].y - top },
      { x: q[1].x + side, y: q[1].y - top },
      { x: q[2].x + side * skew, y: q[2].y + bottom },
      { x: q[3].x - side * skew, y: q[3].y + bottom },
    ];
    const p = layout.perspective;
    const railOuter = grow(p ? 18 : 10, p ? 14 : 10, p ? 22 : 10);
    const feltEdge = grow(p ? 6 : 4, p ? 5 : 4, p ? 7 : 4);

    const rail = new FillGradient({
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: T.rail[0] },
        { offset: 0.5, color: T.rail[1] },
        { offset: 0.85, color: T.rail[0] },
        { offset: 1, color: T.rail[1] },
      ],
    });
    const felt = new FillGradient({
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: T.felt[1] },
        { offset: 0.25, color: T.felt[0] },
        { offset: 1, color: T.felt[1] },
      ],
    });
    const g = this.surface.clear();
    g.roundShape(
      railOuter.map((pt) => ({ x: pt.x, y: pt.y + 12 })),
      22,
    ).fill({ color: 0x000000, alpha: 0.4 });
    g.roundShape(railOuter, 22).fill(rail).stroke({ width: 1.5, color: T.trim, alpha: 0.75 });
    g.roundShape(feltEdge, 12).fill(felt);
    g.roundShape(feltEdge, 12).stroke({ width: 8, color: 0x000000, alpha: 0.22, alignment: 1 }); // rail casts onto the felt
    g.roundShape(feltEdge, 12).stroke({ width: 1.5, color: T.trim, alpha: 0.55 });
    // light pooling in the middle of the cloth
    const b = layout.table.bounds;
    const pool = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: 'rgba(255,255,255,0.13)' },
        { offset: 1, color: 'rgba(255,255,255,0)' },
      ],
    });
    g.ellipse(b.x + b.w / 2, b.y + b.h * 0.45, b.w * 0.46, b.h * 0.62).fill(pool);
  }

  private addSpot(key: BetKey, spot: Spot) {
    const T = THEME;
    const isNumber = key.startsWith('n:');
    const n = isNumber ? Number(key.slice(2)) : -1;
    const pts = flat(spot.quad);

    const draw = !this.rendered; // a rendered cloth already carries its print and labels
    // printed layout: one Graphics for every line and oval
    if (draw) this.print.poly(pts).stroke({ width: 1.6, color: T.line, alpha: 0.85, join: 'round' });
    if (draw && isNumber) {
      const c = colorOf(n);
      const color = c === 'red' ? T.red : c === 'green' ? T.green : T.black;
      const rx = spot.w * 0.4;
      const ry = spot.h * 0.37;
      const edge = { width: 1, color: 0xffffff, alpha: c === 'black' ? 0.28 : 0.2 };
      if (n === 0) {
        // zero is a long pill that follows its (slanted) cell
        const pill = inset(spot.quad, Math.min(spot.w, spot.h) * 0.13);
        const rad = Math.min(spot.w, spot.h) * 0.32;
        this.print
          .roundShape(
            pill.map((pt) => ({ x: pt.x + 1, y: pt.y + 2 })),
            rad,
          )
          .fill({ color: 0x000000, alpha: 0.28 });
        this.print.roundShape(pill, rad).fill(color).stroke(edge);
      } else {
        this.print.ellipse(spot.cx + 1, spot.cy + 2, rx, ry).fill({ color: 0x000000, alpha: 0.28 });
        this.print.ellipse(spot.cx, spot.cy, rx, ry).fill(color).stroke(edge);
      }
    }

    // hit target: an invisible container with a polygon hit area
    const hit = new Container();
    hit.hitArea = new Polygon(pts);
    hit.eventMode = 'static';
    hit.cursor = 'pointer';
    hit.on('pointertap', (e: FederatedPointerEvent) => {
      if (!this.betsOpen || e.button > 0) return;
      this.onSpotTap?.(key, { x: e.global.x, y: e.global.y });
    });
    hit.on('pointerover', () => this.showCoverage(key, true));
    hit.on('pointerout', () => this.showCoverage(key, false));
    this.hitLayer.addChild(hit);

    const minSide = Math.min(spot.w, spot.h);
    if (!draw) {
      // nothing to print
    } else if (isNumber) {
      const num = new BitmapText({ text: String(n), style: { fontFamily: BITMAP_FONT, fontSize: Math.max(11, minSide * 0.42) } });
      num.anchor.set(0.5);
      num.position.set(spot.cx, spot.cy);
      this.labels.addChild(num);
    } else if (key === 'red' || key === 'black') {
      const a = spot.rotated ? spot.h * 0.3 : spot.w * 0.3;
      const b2 = (spot.rotated ? spot.w : spot.h) * 0.3;
      const pts2 = spot.rotated ? [0, -a, b2, 0, 0, a, -b2, 0] : [-a, 0, 0, -b2, a, 0, 0, b2];
      const d = new Graphics()
        .poly(pts2.map((v, i) => v + (i % 2 ? 2 : 1)))
        .fill({ color: 0x000000, alpha: 0.28 })
        .poly(pts2)
        .fill(key === 'red' ? T.red : T.black)
        .stroke({ width: 1.2, color: 0xffffff, alpha: 0.35 });
      d.position.set(spot.cx, spot.cy);
      this.labels.addChild(d);
    } else {
      const long = spot.rotated ? spot.h : spot.w;
      const text = OUTSIDE_LABELS[key as OutsideBet];
      const txt = new Text({
        text,
        style: {
          fontFamily: FONT_UI,
          fontWeight: '700',
          fontSize: Math.max(10, Math.min(minSide * 0.44, (long * 0.82) / (text.length * 0.56))),
          fill: T.line,
          letterSpacing: 0.4,
        },
        resolution: 2,
      });
      txt.anchor.set(0.5);
      txt.position.set(spot.cx, spot.cy);
      if (spot.rotated) txt.rotation = -Math.PI / 2;
      this.labels.addChild(txt);
    }

    const hover = new Graphics()
      .poly(flat(inset(spot.quad, 1.5)))
      .fill({ color: 0xffffff, alpha: 0.18 })
      .stroke({ width: 2, color: T.name === 'classic' ? 0xffffff : PALETTE.shard, alpha: 0.95, join: 'round' });
    hover.alpha = 0;
    this.coverLayer.addChild(hover);
    this.views.set(key, { key, spot, hover });
  }

  /** Hovering an outside bet lights every number it covers. */
  private showCoverage(key: BetKey, on: boolean) {
    if (!this.betsOpen && on) return;
    const keys: BetKey[] = key.startsWith('n:') ? [key] : [key, ...coveredNumbers(key).map((n) => `n:${n}` as BetKey)];
    for (const k of keys) {
      const v = this.views.get(k);
      if (v) gsap.to(v.hover, { alpha: on ? 1 : 0, duration: on ? 0.08 : 0.2, overwrite: true });
    }
  }

  /** Open or close the table for betting. A closed table ignores taps and drops its hover highlights. */
  setInteractive(on: boolean) {
    this.betsOpen = on;
    if (!on) for (const v of this.views.values()) gsap.to(v.hover, { alpha: 0, duration: 0.15, overwrite: true });
  }

  /** Point on screen where a spot's chip sits. */
  chipAnchor(key: BetKey) {
    const v = this.views.get(key);
    return v ? { x: v.spot.cx, y: v.spot.cy } : null;
  }

  private chipSize(spot: Spot) {
    return Math.min(spot.w, spot.h * 1.25, 64) * 0.8;
  }

  /** Chips lie on the table: squashed in perspective, with a dark edge under each layer. */
  private buildStack(stack: Stack, spot: Spot, amount: number) {
    const size = this.chipSize(spot);
    const squash = this.layout.perspective ? 0.74 : 1;
    const value = chipFor(amount);
    const tex = this.textures.chips[value];
    const layers = Math.max(1, Math.min(MAX_LAYERS, Math.round(amount / value)));
    const lift = size * 0.12;
    stack.body.removeChildren().forEach((c) => c.destroy());
    const shadow = new Graphics()
      .ellipse(size * 0.08, size * 0.12, size * 0.52, size * 0.52 * squash)
      .fill({ color: 0x000000, alpha: 0.4 });
    stack.body.addChild(shadow);
    for (let i = 0; i < layers; i++) {
      const edge = new Sprite(tex);
      edge.anchor.set(0.5);
      edge.setSize(size, size * squash);
      edge.tint = 0x3c3c4a;
      edge.position.set(0, -i * lift + lift * 0.92);
      const top = new Sprite(tex);
      top.anchor.set(0.5);
      top.setSize(size, size * squash);
      top.position.set(0, -i * lift);
      stack.body.addChild(edge, top);
    }
    // The chip art shows its own denomination; any other total gets a badge above the stack.
    const plain = (CHIP_VALUES as readonly number[]).includes(amount);
    stack.badge.visible = !plain;
    if (!plain) {
      stack.label.text = formatChip(amount);
      stack.label.style.fontSize = Math.max(10, size * 0.3);
      const w = stack.label.width + size * 0.26,
        h = size * 0.42;
      stack.badgeBg
        .clear()
        .roundRect(-w / 2, -h / 2, w, h, h / 2)
        .fill({ color: 0x0b0616, alpha: 0.88 })
        .stroke({ width: 1, color: PALETTE.champagne, alpha: 0.8 });
      stack.badge.position.set(0, -(layers - 1) * lift - size * 0.5 * squash - h * 0.62);
    }
    stack.amount = amount;
  }

  /** Sync chip stacks to the bet map. `pop` animates changed stacks. */
  setBets(bets: Bets, pop = true) {
    for (const [key, stack] of this.stacks) {
      if (!bets[key]) {
        gsap.killTweensOf(stack.root.scale);
        gsap.killTweensOf(stack.root);
        stack.root.destroy({ children: true });
        this.stacks.delete(key);
      }
    }
    for (const [key, amount] of Object.entries(bets) as [BetKey, number][]) {
      const view = this.views.get(key);
      if (!view || !amount) continue;
      let stack = this.stacks.get(key);
      if (!stack) {
        const root = new Container();
        const body = new Container();
        const badge = new Container();
        const label = new BitmapText({ text: '', style: { fontFamily: BITMAP_FONT, fontSize: 14 } });
        label.anchor.set(0.5);
        const badgeBg = new Graphics();
        badge.addChild(badgeBg, label);
        root.addChild(body, badge);
        root.position.set(view.spot.cx, view.spot.cy);
        root.zIndex = view.spot.cy; // nearer stacks draw over farther ones
        this.chipLayer.addChild(root);
        stack = { root, body, badge, badgeBg, label, amount: 0 };
        this.stacks.set(key, stack);
      }
      if (stack.amount === amount) continue;
      this.buildStack(stack, view.spot, amount);
      if (pop) {
        gsap.fromTo(stack.root.scale, { x: 1.3, y: 1.3 }, { x: 1, y: 1, duration: 0.28, ease: 'back.out(3)', overwrite: true });
      }
    }
  }

  /** Winning stacks pulse and stay; losing stacks are swept off the felt. */
  resolveChips(winning: Set<string>) {
    for (const [key, stack] of this.stacks) {
      if (winning.has(key)) {
        gsap.to(stack.root.scale, {
          x: stack.root.scale.x * 1.2,
          y: stack.root.scale.y * 1.2,
          duration: 0.35,
          yoyo: true,
          repeat: 3,
          ease: 'sine.inOut',
        });
      } else {
        gsap.to(stack.root, { alpha: 0, y: stack.root.y - 26, duration: 0.45, delay: 0.25 + Math.random() * 0.2, ease: 'power2.in' });
      }
    }
  }

  /** Place a strike plate on a number. */
  addPlate(strike: Strike, animate = true) {
    const view = this.views.get(`n:${strike.number}`);
    if (!view) return;
    const { spot } = view;
    const s = Math.min(spot.w, spot.h * 1.1) * 0.56;
    const plate = new Container();
    plate.position.set(spot.cx, spot.cy);
    const shard = new FillGradient({
      end: { x: 0.2, y: 1 },
      colorStops: [
        { offset: 0, color: 0xe9fffc },
        { offset: 0.45, color: PALETTE.shard },
        { offset: 1, color: 0x7a5cff },
      ],
    });
    const g = new Graphics();
    g.regularPoly(0, 0, s, 6, 0).fill({ color: PALETTE.shard, alpha: 0.25 });
    g.regularPoly(0, 0, s * 0.82, 6, 0)
      .fill(shard)
      .stroke({ width: 1.5, color: 0xffffff, alpha: 0.95 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const k = s * 0.82 * 0.866;
      g.moveTo(Math.cos(a) * k, Math.sin(a) * k)
        .lineTo(-Math.cos(a) * k, -Math.sin(a) * k)
        .stroke({ width: 1, color: 0xffffff, alpha: 0.35 });
    }
    const label = new BitmapText({ text: `${strike.mult}×`, style: { fontFamily: BITMAP_FONT, fontSize: s * 0.5 } });
    label.tint = 0x1b0f33;
    label.anchor.set(0.5);
    plate.addChild(g, label);
    if (spot.h > s * 2.3) {
      const num = new BitmapText({ text: String(strike.number), style: { fontFamily: BITMAP_FONT, fontSize: s * 0.34 } });
      num.anchor.set(0.5);
      num.position.set(0, s * 1.0);
      plate.addChild(num);
    }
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
  }

  /** A bet under a strike plate moves to the cell corner so both stay readable. */
  private tuckChip(n: number, animate: boolean) {
    const stack = this.stacks.get(`n:${n}`);
    const view = this.views.get(`n:${n}`);
    if (!stack || !view) return;
    const { spot } = view;
    const to = { x: spot.cx + spot.w * 0.3, y: spot.cy + spot.h * 0.3 };
    if (animate) {
      gsap.to(stack.root, { x: to.x, y: to.y, duration: 0.35, ease: 'power2.out', delay: 0.2 });
      gsap.to(stack.root.scale, { x: 0.62, y: 0.62, duration: 0.35, ease: 'power2.out', delay: 0.2, overwrite: true });
    } else {
      stack.root.position.set(to.x, to.y);
      stack.root.scale.set(0.62);
    }
  }

  /** Remove the last round's multiplier plates and result marker. */
  clearRound() {
    for (const layer of [this.plateLayer, this.resultLayer]) {
      layer.children.forEach((c) => gsap.killTweensOf(c));
      layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    }
    this.plates.clear();
    for (const [key, s] of this.stacks) {
      const view = this.views.get(key);
      gsap.killTweensOf(s.root);
      gsap.killTweensOf(s.root.scale);
      if (view) s.root.position.set(view.spot.cx, view.spot.cy);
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
      const view = this.views.get(k);
      if (!view) return;
      const main = i === 0;
      const ring = new Graphics()
        .poly(flat(inset(view.spot.quad, 1)))
        .fill({ color: PALETTE.champagne, alpha: main ? 0.38 : 0.16 })
        .stroke({ width: main ? 3 : 1.8, color: PALETTE.champagne, alpha: 1, join: 'round' });
      this.resultLayer.addChild(ring);
      ring.alpha = 0;
      gsap.to(ring, { alpha: 1, duration: 0.18, delay: main ? 0 : 0.15 + i * 0.03 });
      if (main) gsap.to(ring, { alpha: 0.45, duration: 0.5, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 0.2 });
    });
    const plate = this.plates.get(number);
    if (plate) gsap.to(plate.scale, { x: 1.35, y: 1.35, duration: 0.5, ease: 'back.out(2)', yoyo: true, repeat: 1 });
  }

  get currentLayout() {
    return this.layout;
  }
}
