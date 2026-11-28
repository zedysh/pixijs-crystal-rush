// The wheel, drawn as a tilted 3D object with plain 2D PixiJS:
//  - everything that lies flat (rim, bowl, rotor, pockets) lives in a `disc` container squashed
//    on Y, so a circle becomes the ellipse a camera would see;
//  - the side wall gives the rim thickness, a fixed light overlay shades the spinning rotor;
//  - the turret and the ball stand upright on top and are depth-sorted against each other.
// The rotor is drawn once, cached as a texture and turned by its transform.
// The vector wheel shows instantly; useRenders() then swaps in the Blender-rendered sprites.
import { BitmapText, Container, FillGradient, Graphics, Sprite, Text } from 'pixi.js';
import gsap from 'gsap';
import { PALETTE, THEME } from './theme';
import { WHEEL_ORDER, colorOf } from '../engine/rules';
import { WHEEL_RIM, WHEEL_THICK, WHEEL_TILT } from './layout';
import { BITMAP_FONT, FONT_DISPLAY } from './textures';
import { WHEEL_ART, type RenderMeta, type WheelTextures } from './art';

const R = 200; // design radius; the whole wheel is scaled to the layout
const RO = R * WHEEL_RIM; // outer rim
const THICK = (R * WHEEL_THICK) / WHEEL_TILT; // side wall, in disc space
const STEP = (Math.PI * 2) / WHEEL_ORDER.length;
const NUM_IN = 128,
  NUM_OUT = 154,
  POCKET_IN = 100;
const TRACK_R = 178,
  REST_R = 114,
  BALL_R = 7;
const ROTOR_SPEED = 0.32; // rad/s, clockwise
const VECTOR_GEM_Y = -61; // crystal centre above the wheel axis on the vector wheel, in design px

const pocketAngle = (n: number) => -Math.PI / 2 + WHEEL_ORDER.indexOf(n as (typeof WHEEL_ORDER)[number]) * STEP;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * The roulette wheel: a tilted base, a rotor that turns at a constant speed, the turret and the ball.
 *
 * Drawn in a design space where the ball track has a fixed radius; the scene scales the whole
 * container to the layout. The ball is simulated in polar coordinates (angle, radius) against
 * wall-clock time, so it reaches the server's pocket at the server's time whatever the frame rate.
 */
export class Wheel extends Container {
  private under = new Container(); // floor shadow and the vector base, tilted
  private disc = new Container();
  private rotor = new Container();
  private baseArt = new Graphics();
  private rotorArt = new Container();
  private numbers = new Container();
  private gemY = VECTOR_GEM_Y;
  private turretArt = new Graphics();
  private gemGlow = new Graphics();
  private lighting = new Graphics();
  private rendered = false;
  private markers = new Container();
  private turret = new Container();
  private ball = new Container();
  private ballShadow = new Graphics();
  private ballAngle = -Math.PI / 2;
  private ballRadius = TRACK_R;
  // Wall-clock driven, so the ball lands on time even when the frame rate drops.
  private spin: null | { start: number; dur: number; from: number; to: number; fromRadius: number; number: number; resolve: () => void } =
    null;
  private epoch = performance.now();
  private landed: number | null = null;
  onBounce?: () => void;
  private lastBounce = 0;

  constructor() {
    super();
    this.sortableChildren = true;
    this.disc.scale.y = WHEEL_TILT;
    this.under.scale.y = WHEEL_TILT;
    this.under.zIndex = -2;
    this.buildBase();
    this.buildRotor();
    this.rotor.addChild(this.markers);
    this.disc.addChild(this.rotor);
    this.buildLighting();
    this.ballShadow.circle(0, 0, BALL_R * 1.15).fill({ color: 0x000000, alpha: 0.45 });
    this.disc.addChild(this.ballShadow);
    this.buildTurret();
    this.buildBall();
    this.buildGemGlow();
    this.disc.zIndex = 0;
    this.turret.zIndex = 2;
    this.addChild(this.under, this.disc, this.turret, this.ball);
    this.eventMode = 'none';
    this.placeBall();
  }

  /** Floor shadow, side wall, lacquered rim and the sloped bowl. */
  private buildBase() {
    const T = THEME;
    const shadow = new Graphics();
    shadow.circle(0, THICK + 26, RO + 14).fill({ color: 0x000000, alpha: 0.28 });
    shadow.circle(0, THICK + 12, RO + 5).fill({ color: 0x000000, alpha: 0.35 });
    this.under.addChild(shadow, this.baseArt);
    const g = this.baseArt;

    // Side wall: a cylinder shaded across its width.
    const side = new FillGradient({
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: T.wheelSide[0] },
        { offset: 0.22, color: T.wheelSide[1] },
        { offset: 0.5, color: T.wheelSide[0] },
        { offset: 0.86, color: T.wheelSide[1] },
        { offset: 1, color: T.wheelSide[0] },
      ],
    });
    g.circle(0, THICK, RO).fill(side);
    g.rect(-RO, 0, RO * 2, THICK).fill(side);
    g.circle(0, THICK, RO).stroke({ width: 2, color: T.trim, alpha: 0.35, alignment: 1 });

    // Top face of the rim, lit from the upper left.
    const rim = new FillGradient({
      start: { x: 0.15, y: 0 },
      end: { x: 0.85, y: 1 },
      colorStops: [
        { offset: 0, color: T.wheelRim[0] },
        { offset: 0.55, color: T.wheelRim[1] },
        { offset: 1, color: T.wheelRim[0] },
      ],
    });
    g.circle(0, 0, RO).fill(rim);
    g.circle(0, 0, RO - 2).stroke({ width: 2.5, color: T.trim, alpha: 0.85 });
    g.circle(0, 0, 195).stroke({ width: 1.2, color: T.trim, alpha: 0.45 });

    // Bowl: falls away from the lip toward the rotor.
    const bowl = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0.39,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: T.bowl[0] },
        { offset: 0.75, color: T.bowl[1] },
        { offset: 1, color: T.wheelRim[0] },
      ],
    });
    g.circle(0, 0, 193).fill(bowl);
    g.circle(0, 0, 186).stroke({ width: 1, color: 0xffffff, alpha: 0.12 }); // ball track groove
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      g.save();
      g.rotateTransform(a + (i % 2 ? Math.PI / 2 : 0)).translateTransform(Math.cos(a) * 172, Math.sin(a) * 172);
      g.poly([0, -9, 4, 0, 0, 9, -4, 0]).fill(T.metal[2]).stroke({ width: 1, color: T.metal[1], alpha: 0.9 });
      g.restore();
    }
  }

  private buildRotor() {
    const T = THEME;
    const face = this.rotorArt;
    const numbers = this.numbers;
    const g = new Graphics();
    g.circle(0, 0, NUM_OUT + 6).fill(0x08040f);
    WHEEL_ORDER.forEach((n, i) => {
      const a0 = -Math.PI / 2 + (i - 0.5) * STEP;
      const a1 = a0 + STEP;
      const c = colorOf(n);
      const color = c === 'red' ? T.red : c === 'green' ? T.green : T.black;
      g.moveTo(Math.cos(a0) * NUM_IN, Math.sin(a0) * NUM_IN)
        .arc(0, 0, NUM_OUT, a0, a1)
        .arc(0, 0, NUM_IN, a1, a0, true)
        .closePath()
        .fill(color);
      // pocket floor carries a dimmed tint of its number colour, as on a real wheel
      g.moveTo(Math.cos(a0) * POCKET_IN, Math.sin(a0) * POCKET_IN)
        .arc(0, 0, NUM_IN - 1.5, a0, a1)
        .arc(0, 0, POCKET_IN, a1, a0, true)
        .closePath()
        .fill(color)
        .moveTo(Math.cos(a0) * POCKET_IN, Math.sin(a0) * POCKET_IN)
        .arc(0, 0, NUM_IN - 1.5, a0, a1)
        .arc(0, 0, POCKET_IN, a1, a0, true)
        .closePath()
        .fill({ color: 0x000000, alpha: c === 'black' ? 0.15 : 0.45 });
      g.moveTo(Math.cos(a0) * POCKET_IN, Math.sin(a0) * POCKET_IN)
        .lineTo(Math.cos(a0) * NUM_OUT, Math.sin(a0) * NUM_OUT)
        .stroke({ width: 1.8, color: T.metal[1], alpha: 0.85 });
    });
    g.circle(0, 0, NUM_OUT).stroke({ width: 2.5, color: T.metal[2], alpha: 1 });
    g.circle(0, 0, NUM_IN).stroke({ width: 1.4, color: T.metal[1], alpha: 0.7 });
    g.circle(0, 0, POCKET_IN).stroke({ width: 2.5, color: T.metal[2], alpha: 1 });

    // cone
    const cone = new FillGradient({
      type: 'radial',
      center: { x: 0.4, y: 0.34 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: T.cone[0] },
        { offset: 1, color: T.cone[1] },
      ],
    });
    g.circle(0, 0, POCKET_IN - 2).fill(cone);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.moveTo(0, 0)
        .lineTo(Math.cos(a) * (POCKET_IN - 3), Math.sin(a) * (POCKET_IN - 3))
        .stroke({ width: 1, color: 0x000000, alpha: 0.16 });
    }
    // four arms of the turret
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotateTransform((i / 4) * Math.PI * 2 + Math.PI / 4);
      g.roundRect(-3.5, -POCKET_IN + 10, 7, POCKET_IN - 34, 3.5)
        .fill(T.metal[2])
        .stroke({ width: 1, color: T.metal[1], alpha: 0.8 });
      g.circle(0, -POCKET_IN + 14, 6).fill(T.metal[1]);
      g.restore();
    }
    face.addChild(g);

    WHEEL_ORDER.forEach((n, i) => {
      const a = -Math.PI / 2 + i * STEP;
      const t = new Text({
        text: String(n),
        style: { fontFamily: FONT_DISPLAY, fontWeight: '700', fontSize: 12.5, fill: 0xffffff },
        resolution: 3,
      });
      t.anchor.set(0.5);
      t.position.set(Math.cos(a) * 141.5, Math.sin(a) * 141.5);
      t.rotation = a + Math.PI / 2;
      numbers.addChild(t);
    });
    face.cacheAsTexture({ resolution: 3, antialias: true });
    numbers.cacheAsTexture({ resolution: 3, antialias: true });
    this.rotor.addChild(face, numbers);
  }

  /** A fixed light over the spinning rotor: the wheel turns, the highlights stay put. */
  private buildLighting() {
    const shade = new FillGradient({
      start: { x: 0.2, y: 0 },
      end: { x: 0.8, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(255,255,255,0.20)' },
        { offset: 0.45, color: 'rgba(255,255,255,0)' },
        { offset: 0.55, color: 'rgba(0,0,0,0)' },
        { offset: 1, color: 'rgba(0,0,0,0.42)' },
      ],
    });
    const g = this.lighting.circle(0, 0, NUM_OUT + 6).fill(shade);
    // a soft specular streak on the lacquered rim
    g.moveTo(Math.cos(-2.5) * 201, Math.sin(-2.5) * 201)
      .arc(0, 0, 201, -2.5, -1.75)
      .stroke({ width: 5, color: 0xffffff, alpha: 0.2, cap: 'round' });
    g.eventMode = 'none';
    this.disc.addChild(g);
  }

  /** Upright turret: stacked cylinders with a faceted gem on top. */
  private buildTurret() {
    const T = THEME;
    const g = this.turretArt;
    const metal = new FillGradient({
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: T.metal[0] },
        { offset: 0.3, color: T.metal[1] },
        { offset: 0.58, color: T.metal[2] },
        { offset: 1, color: T.metal[0] },
      ],
    });
    const drum = (r: number, y0: number, y1: number) => {
      const ry = r * WHEEL_TILT;
      g.ellipse(0, y0, r, ry).fill(metal);
      g.rect(-r, y1, r * 2, y0 - y1).fill(metal);
      g.ellipse(0, y1, r, ry).fill(T.metal[1]).stroke({ width: 1, color: T.metal[0], alpha: 0.6 });
    };
    g.ellipse(4, 3, 40, 40 * WHEEL_TILT).fill({ color: 0x000000, alpha: 0.3 }); // contact shadow
    drum(34, 0, -5);
    drum(13, -5, -20);
    drum(23, -20, -25);
    drum(9, -25, -34);
    // gem: four facets around a vertical axis
    const top = -66,
      mid = -48,
      base = -32,
      w = 15;
    g.poly([0, top, -w, mid, 0, base]).fill(T.gem[1]);
    g.poly([0, top, w, mid, 0, base]).fill(T.gem[2]);
    g.poly([0, top, -w, mid, -3, mid + 2]).fill(T.gem[0]);
    g.poly([0, top, 3, mid + 2, w, mid]).fill({ color: T.gem[0], alpha: 0.45 });
    g.poly([0, top, w, mid, 0, base, -w, mid]).stroke({ width: 1, color: 0xffffff, alpha: 0.8 });
    g.moveTo(-w, mid)
      .lineTo(-3, mid + 2)
      .lineTo(3, mid + 2)
      .lineTo(w, mid)
      .stroke({ width: 1, color: 0xffffff, alpha: 0.6 });
    this.turret.addChild(g);
  }

  /** Soft light around the crystal; it breathes at rest and flares when it fires. */
  private buildGemGlow() {
    const glow = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: 'rgba(210,255,250,0.95)' },
        { offset: 0.25, color: 'rgba(138,245,232,0.5)' },
        { offset: 1, color: 'rgba(138,245,232,0)' },
      ],
    });
    this.gemGlow.circle(0, 0, 60).fill(glow);
    this.gemGlow.blendMode = 'add';
    this.gemGlow.position.set(0, this.gemY);
    this.gemGlow.zIndex = 4;
    this.gemGlow.alpha = 0.32;
    this.gemGlow.scale.set(0.7);
    this.addChild(this.gemGlow);
    gsap.to(this.gemGlow, { alpha: 0.5, duration: 1.8, repeat: -1, yoyo: true, ease: 'sine.inOut' });
  }

  /** Screen position of the crystal, where the lightning starts. */
  gemPoint() {
    return this.toGlobal({ x: 0, y: this.gemY });
  }

  /** Swap the vector art for the Blender renders. The ball, strike markers and lighting stay live. */
  useRenders(tex: WheelTextures) {
    if (this.rendered) return;
    this.rendered = true;
    const place = (texture: WheelTextures['base'], m: RenderMeta) => {
      const s = new Sprite(texture);
      s.anchor.set(m.ax, m.ay);
      s.scale.set((m.w / texture.width) * (100 / m.pxPerUnit)); // either size variant lands at design scale
      return s;
    };
    const base = place(tex.base, WHEEL_ART.base);
    base.zIndex = -1;
    this.addChild(base);
    this.baseArt.visible = false;

    this.rotor.addChildAt(place(tex.rotor, WHEEL_ART.rotor), 0);
    this.rotorArt.visible = false;

    this.turret.addChild(place(tex.turret, WHEEL_ART.turret));
    this.turretArt.visible = false;
    this.numbers.visible = !WHEEL_ART.bakedNumbers;
    this.lighting.alpha = 0.45; // the renders carry their own light; keep a hint so the spin reads
    this.gemY = WHEEL_ART.gemY;
    this.gemGlow.position.set(0, this.gemY);
  }

  private buildBall() {
    const ivory = THEME.name === 'classic';
    const body = new Graphics()
      .circle(0, 0, BALL_R)
      .fill(ivory ? 0xf7f4ea : 0xf4f1ff)
      .circle(1.5, 2, BALL_R - 2)
      .fill({ color: ivory ? 0xb8b0a0 : 0xb9b2d6, alpha: 0.55 })
      .circle(-2.2, -2.4, 2.6)
      .fill(0xffffff)
      .circle(0, 0, BALL_R)
      .stroke({ width: 1, color: ivory ? 0x6e675c : 0x8a80ad, alpha: 0.9 });
    this.ball.addChild(body);
  }

  /** Mark struck pockets on the rotor with a glowing wedge and a tiny multiplier tag. */
  setStrikes(strikes: { number: number; mult: number }[]) {
    this.clearStrikes();
    for (const s of strikes) {
      const a = pocketAngle(s.number);
      const a0 = a - STEP / 2,
        a1 = a + STEP / 2;
      const w = new Graphics()
        .moveTo(Math.cos(a0) * POCKET_IN, Math.sin(a0) * POCKET_IN)
        .arc(0, 0, NUM_OUT, a0, a1)
        .arc(0, 0, POCKET_IN, a1, a0, true)
        .closePath()
        .fill({ color: PALETTE.shard, alpha: 0.5 })
        .stroke({ width: 2, color: 0xffffff, alpha: 0.95 });
      w.blendMode = 'add';
      const tag = new BitmapText({ text: `${s.mult}×`, style: { fontFamily: BITMAP_FONT, fontSize: 12 } });
      tag.tint = PALETTE.shard;
      tag.anchor.set(0.5);
      tag.position.set(Math.cos(a) * 168, Math.sin(a) * 168);
      tag.rotation = a + Math.PI / 2;
      w.alpha = 0;
      tag.alpha = 0;
      this.markers.addChild(w, tag);
    }
  }

  /** Light up the marker for the strike at `index` (the order given to `setStrikes`). */
  revealMarker(index: number) {
    const items = this.markers.children;
    const w = items.at(index * 2),
      t = items.at(index * 2 + 1);
    if (w) w.alpha = 1;
    if (t) t.alpha = 1;
  }

  /** Remove every strike marker, ready for the next round. */
  clearStrikes() {
    this.markers.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  /** Spin the ball so it settles in `number` after `ms`. Resolves when it lands. */
  spinTo(number: number, ms: number): Promise<void> {
    // The ball stays in its pocket between rounds; a new spin flicks it back onto the track.
    const fromRadius = this.ballRadius;
    this.landed = null;
    const dur = ms / 1000;
    const rotorAtEnd = this.rotorAngleAt(performance.now() + ms);
    let to = rotorAtEnd + pocketAngle(number);
    const from = this.ballAngle;
    // The ball runs counter-clockwise: keep 4.5–5.5 full turns of travel.
    while (from - to < Math.PI * 9) to -= Math.PI * 2;
    while (from - to > Math.PI * 11) to += Math.PI * 2;
    return new Promise((resolve) => {
      this.spin = { start: performance.now(), dur, from, to, fromRadius, number, resolve };
    });
  }

  /** Jump straight to a landed state (reconnects, reduced motion). */
  settleOn(number: number) {
    this.spin = null;
    this.landed = number;
    this.ballRadius = REST_R;
  }

  /** Put the ball back on the outer track, as before a spin. */
  resetBall() {
    this.landed = null;
    this.ballRadius = TRACK_R;
  }

  private rotorAngleAt(ms: number) {
    return ((ms - this.epoch) / 1000) * ROTOR_SPEED;
  }

  /** Advance rotor and ball to the current wall-clock time. Called once per frame. */
  update() {
    const now = performance.now();
    this.rotor.rotation = this.rotorAngleAt(now);
    if (this.spin) {
      const s = this.spin;
      const p = Math.min(1, (now - s.start) / 1000 / s.dur);
      this.ballAngle = s.from + (s.to - s.from) * easeOutCubic(p);
      // Radius: on the track, then falls across the deflectors, hops twice, then drops in.
      if (p < 0.05) this.ballRadius = s.fromRadius + (TRACK_R - s.fromRadius) * (p / 0.05);
      else if (p < 0.55) this.ballRadius = TRACK_R;
      else if (p < 0.72) this.ballRadius = TRACK_R - (TRACK_R - 150) * ((p - 0.55) / 0.17);
      else {
        const q = (p - 0.72) / 0.28;
        const hop = Math.abs(Math.sin(q * Math.PI * 2.5)) * (1 - q) * 18;
        this.ballRadius = 150 - (150 - REST_R) * Math.min(1, q * 1.25) + hop;
        const bouncePhase = Math.floor(q * 2.5);
        if (bouncePhase !== this.lastBounce) {
          this.lastBounce = bouncePhase;
          this.onBounce?.();
        }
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
    const x = Math.cos(this.ballAngle) * this.ballRadius;
    const y = Math.sin(this.ballAngle) * this.ballRadius;
    // the pockets sit a little lower than the track
    this.ball.position.set(x, y * WHEEL_TILT + (this.ballRadius < 132 ? 2 : -3));
    this.ballShadow.position.set(x + 3, y + 5);
    // In front of the turret on the near half of the wheel, behind it on the far half.
    this.ball.zIndex = y > 0 ? 3 : 1;
  }

  /** Screen position of a pocket, for effects. */
  pocketPoint(number: number, radius = 140) {
    const a = this.rotor.rotation + pocketAngle(number);
    return this.toGlobal({ x: Math.cos(a) * radius, y: Math.sin(a) * radius * WHEEL_TILT });
  }

  static readonly DESIGN_RADIUS = R;
}
