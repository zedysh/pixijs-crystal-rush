// Screen-space juice: lightning bolts, flash, dimmer and a pooled particle system for
// shards, sparks and coins. Everything is pooled or short-lived; nothing allocates per frame.
import { Container, FillGradient, Graphics, MeshRope, Particle, ParticleContainer, Point, Rectangle, Texture } from 'pixi.js';
import gsap from 'gsap';
import { PALETTE } from './theme';
import type { GameTextures } from './textures';

interface Live {
  p: Particle;
  vx: number;
  vy: number;
  vr: number;
  g: number;
  drag: number;
  life: number;
  max: number;
  spin: boolean;
}

/**
 * Coins, shards and sparks. One `ParticleContainer` and one atlas, so every particle on screen is a single draw call.
 * Particles are pooled and capped by `budget`; a burst that would exceed it is simply smaller.
 */
export class Particles extends Container {
  private pc: ParticleContainer<Particle>;
  private live: Live[] = [];
  private pool: Particle[] = [];
  budget = 420;

  constructor(
    private tex: GameTextures['particles'],
    private width_: number,
    private height_: number,
  ) {
    super();
    this.pc = new ParticleContainer<Particle>({
      texture: tex.coin,
      boundsArea: new Rectangle(0, 0, width_, height_),
      dynamicProperties: { position: true, rotation: true, vertex: true, color: true, uvs: true },
    });
    this.pc.blendMode = 'normal';
    this.addChild(this.pc);
    this.eventMode = 'none';
  }

  /** Tell the container the canvas size (CSS px). Its bounds are not computed from the particles. */
  resize(w: number, h: number) {
    this.width_ = w;
    this.height_ = h;
    this.pc.boundsArea = new Rectangle(0, 0, w, h);
  }

  private take(texture: Texture): Particle | null {
    if (this.live.length >= this.budget) return null;
    let p = this.pool.pop();
    if (!p) {
      p = new Particle({ texture, anchorX: 0.5, anchorY: 0.5 });
      this.pc.addParticle(p);
    }
    p.texture = texture;
    p.alpha = 1;
    return p;
  }

  burst(
    x: number,
    y: number,
    opts: { kind: 'shard' | 'spark' | 'coin'; count: number; speed: number; tint?: number; gravity?: number; scale?: number; up?: boolean },
  ) {
    const texture = this.tex[opts.kind];
    for (let i = 0; i < opts.count; i++) {
      const p = this.take(texture);
      if (!p) break;
      const a = opts.up ? -Math.PI / 2 + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2;
      const v = opts.speed * (0.45 + Math.random() * 0.75);
      p.x = x;
      p.y = y;
      p.rotation = Math.random() * Math.PI * 2;
      const s = (opts.scale ?? 1) * (0.5 + Math.random() * 0.7);
      p.scaleX = s;
      p.scaleY = s;
      p.tint = opts.tint ?? 0xffffff;
      const max = 0.6 + Math.random() * (opts.kind === 'coin' ? 1.4 : 0.6);
      this.live.push({
        p,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vr: (Math.random() - 0.5) * 12,
        g: opts.gravity ?? 0,
        drag: opts.kind === 'spark' ? 2.5 : 0.6,
        life: 0,
        max,
        spin: opts.kind === 'coin',
      });
    }
  }

  /** Coins raining from the top of the screen for big wins. */
  shower(count: number) {
    for (let i = 0; i < count; i++) {
      gsap.delayedCall(Math.random() * 1.4, () => {
        this.burst(Math.random() * this.width_, -20, {
          kind: 'coin',
          count: 1,
          speed: 120,
          gravity: 900,
          scale: 0.9 + Math.random() * 0.6,
        });
      });
    }
  }

  /** Move every live particle by `dt` seconds and return the finished ones to the pool. */
  /** Drop every live particle at once (they are pooled, not destroyed). */
  clear() {
    for (const l of this.live) {
      l.p.alpha = 0;
      this.pool.push(l.p);
    }
    this.live.length = 0;
  }

  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i];
      l.life += dt;
      const p = l.p;
      l.vy += l.g * dt;
      l.vx *= 1 - l.drag * dt;
      l.vy *= 1 - l.drag * dt * 0.4;
      p.x += l.vx * dt;
      p.y += l.vy * dt;
      p.rotation += l.vr * dt;
      if (l.spin) p.scaleX = Math.abs(Math.cos(l.life * 9)) * p.scaleY; // coin flip
      const k = l.life / l.max;
      p.alpha = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      if (l.life >= l.max || p.y > this.height_ + 40) {
        p.alpha = 0;
        this.pool.push(p);
        this.live.splice(i, 1);
      }
    }
  }
}

/**
 * The strike effect: a dimmer over the table, the bolts, a full-screen flash and a flare on the crystal.
 * All sizes are CSS pixels of the canvas.
 */
export class Lightning extends Container {
  private flash = new Graphics();
  private flare = new Graphics();
  readonly dimmer = new Graphics();
  private w = 0;
  private flareScale = 1;

  constructor() {
    super();
    this.eventMode = 'none';
  }

  /** The dimmer lives under the plates, the flash above everything; the scene places both. */
  resize(w: number, h: number) {
    this.w = w;
    this.dimmer
      .clear()
      .rect(-40, -40, w + 80, h + 80)
      .fill(0x07040f); // oversized for screen shake
    this.flash.clear().rect(0, 0, w, h).fill(0xdffcff);
    this.flash.alpha = 0;
    this.flash.blendMode = 'add';
    if (!this.flash.parent) this.addChild(this.flash);
  }

  /** Light gathers at `at` over `seconds`: the tell that strikes are coming. */
  charge(at: { x: number; y: number }, seconds: number, scale = 1) {
    if (!this.flare.parent) {
      const glow = new FillGradient({
        type: 'radial',
        center: { x: 0.5, y: 0.5 },
        innerRadius: 0,
        outerCenter: { x: 0.5, y: 0.5 },
        outerRadius: 0.5,
        colorStops: [
          { offset: 0, color: 'rgba(255,255,255,1)' },
          { offset: 0.18, color: 'rgba(170,250,240,0.75)' },
          { offset: 0.5, color: 'rgba(138,245,232,0.2)' },
          { offset: 1, color: 'rgba(138,245,232,0)' },
        ],
      });
      this.flare.circle(0, 0, 120).fill(glow);
      this.flare.blendMode = 'add';
      this.addChild(this.flare);
    }
    this.flareScale = scale;
    this.flare.position.set(at.x, at.y);
    gsap.killTweensOf([this.flare, this.flare.scale]);
    this.flare.alpha = 0;
    this.flare.scale.set(0.2 * scale);
    gsap.to(this.flare, { alpha: 1, duration: seconds, ease: 'power2.in' });
    gsap.to(this.flare.scale, { x: 0.9 * scale, y: 0.9 * scale, duration: seconds, ease: 'power3.in' });
  }

  /** Let the gathered light on the crystal fade after the last strike. */
  release() {
    gsap.killTweensOf([this.flare, this.flare.scale]);
    gsap.to(this.flare, { alpha: 0, duration: 0.6, ease: 'power2.out' });
  }

  /** Remove every bolt in flight and put out the flash and the flare, without fading. */
  clear() {
    for (const child of [...this.children]) {
      if (child instanceof MeshRope) {
        gsap.killTweensOf(child);
        child.destroy();
      }
    }
    gsap.killTweensOf([this.flash, this.flare, this.flare.scale]);
    this.flash.alpha = 0;
    this.flare.alpha = 0;
  }

  /** Darken or restore everything under this layer, so strikes and big wins read against the table. */
  dim(on: boolean) {
    gsap.to(this.dimmer, { alpha: on ? 0.55 : 0, duration: on ? 0.3 : 0.5, ease: 'power2.out' });
  }

  /**
   * A jagged bolt to (x, y) that fades out. It leaves from `from`, else from above.
   * Each bolt is two textured ropes, a wide tinted glow and a thin white core, both additive, so
   * the edges are soft and the ends taper. A faint leader flickers along another path first.
   */
  strike(x: number, y: number, intensity = 1, from?: { x: number; y: number }) {
    const sx = from ? from.x : x + (Math.random() - 0.5) * this.w * 0.35;
    const sy = from ? from.y : -10;
    const leader = this.rope(bolt(sx, sy, x, y, 5), 3, 0xffffff, 0.4);
    gsap.to(leader, { alpha: 0, duration: 0.09, onComplete: () => leader.destroy() });
    gsap.delayedCall(0.06, () => this.discharge(sx, sy, x, y, intensity, from !== undefined));
  }

  private discharge(sx: number, sy: number, x: number, y: number, intensity: number, kick: boolean) {
    const pts = bolt(sx, sy, x, y, 6);
    const mid = Math.floor(pts.length / 4) * 2;
    const fork = bolt(pts[mid], pts[mid + 1], pts[mid] + (Math.random() - 0.5) * 160, pts[mid + 1] + 80 + Math.random() * 80, 4);
    const parts = [
      this.rope(pts, 30 * intensity, PALETTE.shard, 0.42),
      this.rope(pts, 5 * intensity, 0xffffff, 1),
      this.rope(fork, 12, PALETTE.shard, 0.3),
      this.rope(fork, 2.5, 0xffffff, 0.8),
    ];
    const tl = gsap.timeline({ onComplete: () => parts.forEach((p) => p.destroy()) });
    tl.to(parts, { alpha: 0.25, duration: 0.05, repeat: 1, yoyo: true }).to(parts, { alpha: 0, duration: 0.3, ease: 'power2.in' });
    gsap.fromTo(this.flash, { alpha: 0.22 * intensity }, { alpha: 0, duration: 0.3, ease: 'power2.out', overwrite: true });
    if (kick && this.flare.parent) {
      // the source kicks with every discharge
      const s = this.flareScale;
      gsap.fromTo(
        this.flare.scale,
        { x: 1.5 * s * intensity, y: 1.5 * s * intensity },
        { x: 0.8 * s, y: 0.8 * s, duration: 0.3, ease: 'power3.out', overwrite: true },
      );
    }
  }

  /** One additive rope along a flat [x, y, ...] path. A bolt never moves, so it is built once. */
  private rope(path: number[], width: number, tint: number, alpha: number): MeshRope {
    const points: Point[] = [];
    for (let i = 0; i < path.length; i += 2) points.push(new Point(path[i], path[i + 1]));
    const rope = new MeshRope({ texture: boltTexture(), points, width });
    rope.autoUpdate = false; // the per-frame update would also reset the width to the texture's height
    rope.tint = tint;
    rope.alpha = alpha;
    rope.blendMode = 'add';
    this.addChildAt(rope, 0);
    return rope;
  }
}

let boltStrip: Texture | null = null;
/** The strip every bolt is cut from: bright down the middle, soft at the sides, tapered at the ends. */
function boltTexture(): Texture {
  if (boltStrip) return boltStrip;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE; // no 2D canvas: bolts fall back to plain strips
  const across = ctx.createLinearGradient(0, 0, 0, 32);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 128, 32);
  const along = ctx.createLinearGradient(0, 0, 128, 0);
  along.addColorStop(0, 'rgba(0,0,0,0.2)');
  along.addColorStop(0.12, 'rgba(0,0,0,1)');
  along.addColorStop(0.85, 'rgba(0,0,0,1)');
  along.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 128, 32);
  boltStrip = Texture.from(canvas);
  return boltStrip;
}

/**
 * Dust in the light: a few dozen specks drifting where the lamp falls. One ParticleContainer,
 * created once, nothing allocated afterwards.
 */
export class Dust extends Container {
  private pc: ParticleContainer<Particle>;
  private motes: { p: Particle; vx: number; vy: number; phase: number; base: number }[] = [];
  private area = new Rectangle(0, 0, 1, 1);

  constructor(texture: Texture, count = 46) {
    super();
    this.pc = new ParticleContainer<Particle>({
      texture,
      boundsArea: this.area,
      dynamicProperties: { position: true, color: true },
    });
    this.pc.blendMode = 'add';
    for (let i = 0; i < count; i++) {
      const p = new Particle({ texture, anchorX: 0.5, anchorY: 0.5, tint: 0xfff4dc });
      const size = 0.08 + Math.random() * 0.16;
      p.scaleX = size;
      p.scaleY = size;
      this.pc.addParticle(p);
      this.motes.push({
        p,
        vx: 3 + Math.random() * 7,
        vy: -(2 + Math.random() * 5),
        phase: Math.random() * 6.28,
        base: 0.1 + Math.random() * 0.3,
      });
    }
    this.addChild(this.pc);
    this.eventMode = 'none';
  }

  /** Scatter the motes over `area`; they wrap around its edges from then on. */
  place(area: Rectangle) {
    this.area = area;
    this.pc.boundsArea = area;
    for (const m of this.motes) {
      m.p.x = area.x + Math.random() * area.width;
      m.p.y = area.y + Math.random() * area.height;
    }
  }

  /** Drift and twinkle. `dt` is seconds since the last frame. */
  update(dt: number) {
    const a = this.area;
    for (const m of this.motes) {
      m.phase += dt * 0.9;
      m.p.x += m.vx * dt;
      m.p.y += m.vy * dt;
      if (m.p.x > a.x + a.width) m.p.x = a.x;
      if (m.p.y < a.y) m.p.y = a.y + a.height;
      m.p.alpha = m.base * (0.55 + 0.45 * Math.sin(m.phase)); // a slow twinkle as it turns in the light
    }
  }
}

/** Midpoint displacement: a natural-looking lightning path as flat [x, y, ...] points. */
function bolt(x1: number, y1: number, x2: number, y2: number, depth: number): number[] {
  let pts: { x: number; y: number }[] = [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ];
  let offset = Math.hypot(x2 - x1, y2 - y1) * 0.18;
  for (let d = 0; d < depth; d++) {
    const next: { x: number; y: number }[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1];
      const nx = -(b.y - a.y),
        ny = b.x - a.x;
      const len = Math.hypot(nx, ny) || 1;
      const o = (Math.random() - 0.5) * offset;
      next.push({ x: (a.x + b.x) / 2 + (nx / len) * o, y: (a.y + b.y) / 2 + (ny / len) * o }, b);
    }
    pts = next;
    offset *= 0.52;
  }
  return pts.flatMap((p) => [p.x, p.y]);
}
