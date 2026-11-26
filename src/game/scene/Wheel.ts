// The wheel: a top-down 2D rotor drawn once with Graphics, cached as a texture, and turned by
// its transform. The ball is simulated in polar coordinates and lands on the server's number.
import { BitmapText, Container, FillGradient, Graphics, Text } from 'pixi.js';
import { PALETTE, WHEEL_ORDER, colorOf } from '../constants';
import { BITMAP_FONT, FONT_DISPLAY } from './textures';

const R = 200; // design radius; the whole wheel is scaled to the layout
const STEP = (Math.PI * 2) / WHEEL_ORDER.length;
const NUM_IN = 128, NUM_OUT = 152, POCKET_IN = 100;
const TRACK_R = 178, REST_R = 114, BALL_R = 7;
const ROTOR_SPEED = 0.32; // rad/s, clockwise

const pocketAngle = (n: number) => -Math.PI / 2 + WHEEL_ORDER.indexOf(n as (typeof WHEEL_ORDER)[number]) * STEP;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export class Wheel extends Container {
  private rotor = new Container();
  private markers = new Container();
  private ball = new Container();
  private ballAngle = -Math.PI / 2;
  private ballRadius = TRACK_R;
  // Wall-clock driven, so the ball lands on time even when the frame rate drops.
  private spin: null | { start: number; dur: number; from: number; to: number; number: number; resolve: () => void } = null;
  private epoch = performance.now();
  private landed: number | null = null;
  onBounce?: () => void;
  private lastBounce = 0;

  constructor() {
    super();
    this.buildStatic();
    this.buildRotor();
    this.addChild(this.rotor, this.ball);
    this.rotor.addChild(this.markers);
    this.buildBall();
    this.placeBall();
  }

  private buildStatic() {
    const bowl = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 }, innerRadius: 0.3,
      outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.5,
      colorStops: [{ offset: 0, color: 0x3a2668 }, { offset: 1, color: 0x120a24 }],
    });
    const g = new Graphics();
    g.circle(0, 0, R + 10).fill({ color: 0x000000, alpha: 0.35 }); // drop shadow
    g.circle(0, 0, R).fill(bowl).stroke({ width: 3, color: PALETTE.champagne, alpha: 0.55 });
    g.circle(0, 0, R - 8).stroke({ width: 1, color: PALETTE.champagne, alpha: 0.25 });
    // ball track
    g.circle(0, 0, 192).fill({ color: 0x26173f }).stroke({ width: 1.5, color: 0x8a6bc9, alpha: 0.45 });
    g.circle(0, 0, 164).fill({ color: 0x1b1030 });
    // deflectors
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      g.save();
      g.rotateTransform(a).translateTransform(Math.cos(a) * 170, Math.sin(a) * 170);
      g.poly([0, -7, 3.5, 0, 0, 7, -3.5, 0]).fill({ color: PALETTE.champagne, alpha: 0.7 });
      g.restore();
    }
    this.addChild(g);
  }

  private buildRotor() {
    const face = new Container();
    const g = new Graphics();
    g.circle(0, 0, NUM_OUT + 6).fill(0x140b26);
    WHEEL_ORDER.forEach((n, i) => {
      const a0 = -Math.PI / 2 + (i - 0.5) * STEP;
      const a1 = a0 + STEP;
      const c = colorOf(n);
      const color = c === 'red' ? PALETTE.ruby : c === 'green' ? PALETTE.jade : PALETTE.onyx;
      g.moveTo(Math.cos(a0) * NUM_IN, Math.sin(a0) * NUM_IN)
        .arc(0, 0, NUM_OUT, a0, a1)
        .arc(0, 0, NUM_IN, a1, a0, true)
        .closePath()
        .fill(color);
      // pocket bottom
      g.moveTo(Math.cos(a0) * POCKET_IN, Math.sin(a0) * POCKET_IN)
        .arc(0, 0, NUM_IN - 2, a0, a1)
        .arc(0, 0, POCKET_IN, a1, a0, true)
        .closePath()
        .fill(i % 2 ? 0x1d1236 : 0x221640);
      // frets
      g.moveTo(Math.cos(a0) * POCKET_IN, Math.sin(a0) * POCKET_IN)
        .lineTo(Math.cos(a0) * NUM_OUT, Math.sin(a0) * NUM_OUT)
        .stroke({ width: 1.6, color: PALETTE.champagne, alpha: 0.75 });
    });
    g.circle(0, 0, NUM_OUT).stroke({ width: 2, color: PALETTE.champagne, alpha: 0.8 });
    g.circle(0, 0, NUM_IN).stroke({ width: 1.2, color: PALETTE.champagne, alpha: 0.5 });
    g.circle(0, 0, POCKET_IN).stroke({ width: 2, color: PALETTE.champagne, alpha: 0.7 });

    // cone and crystal turret
    const cone = new FillGradient({
      type: 'radial',
      center: { x: 0.42, y: 0.38 }, innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.5,
      colorStops: [{ offset: 0, color: 0x5b3f99 }, { offset: 1, color: 0x1c1033 }],
    });
    g.circle(0, 0, POCKET_IN - 2).fill(cone);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      g.save();
      g.rotateTransform(a);
      g.roundRect(-3, -POCKET_IN + 8, 6, POCKET_IN - 46, 3).fill({ color: PALETTE.champagne, alpha: 0.55 });
      g.restore();
    }
    const facets = 6;
    for (let i = 0; i < facets; i++) {
      const a0 = (i / facets) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / facets) * Math.PI * 2 - Math.PI / 2;
      g.poly([0, 0, Math.cos(a0) * 38, Math.sin(a0) * 38, Math.cos(a1) * 38, Math.sin(a1) * 38])
        .fill({ color: i % 2 ? 0x8af5e8 : 0xb9a6ff, alpha: i % 2 ? 0.85 : 0.6 });
    }
    g.regularPoly(0, 0, 38, 6, 0).stroke({ width: 1.5, color: 0xffffff, alpha: 0.7 });
    g.regularPoly(0, 0, 14, 6, 0).fill({ color: 0xffffff, alpha: 0.85 });
    face.addChild(g);

    WHEEL_ORDER.forEach((n, i) => {
      const a = -Math.PI / 2 + i * STEP;
      const t = new Text({
        text: String(n),
        style: { fontFamily: FONT_DISPLAY, fontWeight: '600', fontSize: 11, fill: PALETTE.quartz },
        resolution: 3,
      });
      t.anchor.set(0.5);
      t.position.set(Math.cos(a) * 141, Math.sin(a) * 141);
      t.rotation = a + Math.PI / 2;
      face.addChild(t);
    });
    face.cacheAsTexture({ resolution: 3, antialias: true });
    this.rotor.addChild(face);
  }

  private buildBall() {
    const shadow = new Graphics().circle(2.5, 3, BALL_R).fill({ color: 0x000000, alpha: 0.45 });
    const body = new Graphics()
      .circle(0, 0, BALL_R).fill(0xf4f1ff)
      .circle(-2.2, -2.4, 2.6).fill({ color: 0xffffff, alpha: 1 })
      .circle(0, 0, BALL_R).stroke({ width: 1, color: 0x9a8fc0, alpha: 0.8 });
    this.ball.addChild(shadow, body);
  }

  /** Mark struck pockets on the rotor with a glowing wedge and a tiny multiplier tag. */
  setStrikes(strikes: { number: number; mult: number }[]) {
    this.markers.removeChildren().forEach((c) => c.destroy({ children: true }));
    for (const s of strikes) {
      const a = pocketAngle(s.number);
      const a0 = a - STEP / 2, a1 = a + STEP / 2;
      const w = new Graphics()
        .moveTo(Math.cos(a0) * NUM_IN, Math.sin(a0) * NUM_IN)
        .arc(0, 0, NUM_OUT, a0, a1)
        .arc(0, 0, NUM_IN, a1, a0, true)
        .closePath()
        .fill({ color: PALETTE.shard, alpha: 0.55 })
        .stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
      w.blendMode = 'add';
      const tag = new BitmapText({ text: `${s.mult}×`, style: { fontFamily: BITMAP_FONT, fontSize: 11 } });
      tag.tint = PALETTE.shard;
      tag.anchor.set(0.5);
      tag.position.set(Math.cos(a) * 162, Math.sin(a) * 162);
      tag.rotation = a + Math.PI / 2;
      w.alpha = 0;
      tag.alpha = 0;
      this.markers.addChild(w, tag);
    }
  }

  revealMarker(index: number) {
    const items = this.markers.children;
    const w = items[index * 2], t = items[index * 2 + 1];
    if (w) w.alpha = 1;
    if (t) t.alpha = 1;
  }

  clearStrikes() {
    this.markers.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  /** Spin the ball so it settles in `number` after `ms`. Resolves when it lands. */
  spinTo(number: number, ms: number): Promise<void> {
    this.landed = null;
    const dur = ms / 1000;
    const rotorAtEnd = this.rotorAngleAt(performance.now() + ms);
    let to = rotorAtEnd + pocketAngle(number);
    const from = this.ballAngle;
    // The ball runs counter-clockwise: keep 4.5–5.5 full turns of travel.
    while (from - to < Math.PI * 9) to -= Math.PI * 2;
    while (from - to > Math.PI * 11) to += Math.PI * 2;
    return new Promise((resolve) => {
      this.spin = { start: performance.now(), dur, from, to, number, resolve };
    });
  }

  /** Jump straight to a landed state (reconnects, reduced motion). */
  settleOn(number: number) {
    this.spin = null;
    this.landed = number;
    this.ballRadius = REST_R;
  }

  resetBall() {
    this.landed = null;
    this.ballRadius = TRACK_R;
  }

  private rotorAngleAt(ms: number) {
    return ((ms - this.epoch) / 1000) * ROTOR_SPEED;
  }

  update() {
    const now = performance.now();
    this.rotor.rotation = this.rotorAngleAt(now);
    if (this.spin) {
      const s = this.spin;
      const p = Math.min(1, (now - s.start) / 1000 / s.dur);
      this.ballAngle = s.from + (s.to - s.from) * easeOutCubic(p);
      // Radius: on the track, then falls across the deflectors, hops twice, then drops in.
      if (p < 0.55) this.ballRadius = TRACK_R;
      else if (p < 0.72) this.ballRadius = TRACK_R - (TRACK_R - 150) * ((p - 0.55) / 0.17);
      else {
        const q = (p - 0.72) / 0.28;
        const hop = Math.abs(Math.sin(q * Math.PI * 2.5)) * (1 - q) * 18;
        this.ballRadius = 150 - (150 - REST_R) * Math.min(1, q * 1.25) + hop;
        const bouncePhase = Math.floor(q * 2.5);
        if (bouncePhase !== this.lastBounce) { this.lastBounce = bouncePhase; this.onBounce?.(); }
      }
      if (p >= 1) {
        this.spin = null;
        this.landed = s.number;
        this.lastBounce = 0;
        s.resolve();
      }
    }
    if (this.landed !== null) {
      this.ballAngle = this.rotor.rotation + pocketAngle(this.landed);
      this.ballRadius = REST_R;
    }
    this.placeBall();
  }

  private placeBall() {
    this.ball.position.set(Math.cos(this.ballAngle) * this.ballRadius, Math.sin(this.ballAngle) * this.ballRadius);
  }

  /** World position (in this wheel's parent space) of a pocket's number, for effects. */
  pocketPoint(number: number, radius = 140) {
    const a = this.rotor.rotation + pocketAngle(number);
    return this.toGlobal({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }

  static readonly DESIGN_RADIUS = R;
}
