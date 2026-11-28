// The Pixi side of the game: owns the Application, every layer, layout and the presentation
// sequences the controller calls (strikes, spin, result, payout).
// Only the Pixi features this game uses are registered (see skipExtensionImports below).
import 'pixi.js/events';
import 'pixi.js/filters';
import { Application, Container, FillGradient, Graphics, Rectangle, Sprite, type Filter, type Texture } from 'pixi.js';
import gsap from 'gsap';
import { type BetKey, type Bets, type ChipValue, TIMING } from '../engine/rules';
import { PALETTE, THEME } from './theme';
import type { Strike } from '../engine/protocol';
import { sfx } from '../game/audio';
import { type Layout, computeLayout } from './layout';
import { Dust, Lightning, Particles } from './Effects';
import { Table } from './Table';
import { Wheel } from './Wheel';
import { BANNER_H, BANNER_W, WinBanner } from './WinBanner';
import type { Tier } from '../game/winTier';
import type { Cents } from '../engine/money';
import { FONT_DISPLAY, FONT_UI, type GameTextures, createTextures, installBitmapFont } from './textures';
import { TABLE_ART, WHEEL_SMALL_UNTIL, loadChipTextures, loadFloorTexture, loadTableTexture, loadWheelTextures } from './art';

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface SceneCallbacks {
  onSpotTap: (key: BetKey, global: { x: number; y: number }) => void;
  /** The frame rate stayed low, so the scene asks to drop to Lite. */
  onSlowDevice?: () => void;
}

const idle = (fn: () => void) =>
  'requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 300);

export class GameScene {
  readonly app = new Application();
  private initPromise: Promise<void> | null = null;
  private destroyed = false;
  /** True once init() has built the scene; until then the presentation methods are no-ops. */
  private ready = false;
  private textures!: GameTextures;
  private bg = new Graphics();
  private room = new Container(); // static backdrop, flattened to one texture
  private floor: Sprite | null = null;
  private floorTexture: Texture | null = null;
  private tablesRequested = new Set<Layout['orientation']>();
  private world = new Container(); // shaken as one
  private wheelHolder = new Container();
  private wheel!: Wheel;
  private table!: Table;
  private plates!: Container;
  private lightning = new Lightning();
  private particles!: Particles;
  private dust!: Dust;
  private banner!: WinBanner;
  private flyLayer = new Container();
  private layout!: Layout;
  private bets: Bets = {};
  private strikes: Strike[] = [];
  private quality: 'high' | 'low' = 'high';
  private plateGlow: Filter | null = null;
  private glowRequested = false;
  private wheelFocused = false;
  fps = 60;

  constructor(
    private host: HTMLElement,
    private cb: SceneCallbacks,
  ) {}

  /** Read through a method so the check is not narrowed away across an `await`: destroy() can run while init waits. */
  private isDestroyed(): boolean {
    return this.destroyed;
  }

  init(quality: 'high' | 'low') {
    this.quality = quality;
    this.initPromise ??= this.doInit();
    return this.initPromise;
  }

  private async doInit() {
    await this.app.init({
      resizeTo: this.host,
      antialias: this.quality === 'high', // MSAA is the first thing a weak GPU can do without
      autoDensity: true,
      resolution: this.resolutionFor(this.quality),
      background: THEME.room[2], // an opaque canvas composites faster than a transparent one
      preference: 'webgl',
      powerPreference: 'high-performance',
      skipExtensionImports: true, // no accessibility or DOM layers: the chrome is real DOM
    });
    if (this.destroyed) return;
    this.host.appendChild(this.app.canvas);
    const ro = new ResizeObserver(() => this.app.queueResize());
    ro.observe(this.host);
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Fonts come in through CSS (@fontsource); wait for them before any Text is rasterised.
    await Promise.all([
      document.fonts.load(`700 32px "${FONT_DISPLAY}"`),
      document.fonts.load(`800 32px "${FONT_DISPLAY}"`),
      document.fonts.load(`700 32px "${FONT_UI}"`),
    ]).catch(() => undefined);
    installBitmapFont();
    this.textures = createTextures(this.app.renderer);

    this.wheel = new Wheel();
    this.wheel.onBounce = () => sfx.play('land');
    this.table = new Table(this.textures);
    this.table.onSpotTap = (key, g) => this.cb.onSpotTap(key, g);
    this.plates = this.table.plateLayer;
    this.particles = new Particles(this.textures.particles, this.app.screen.width, this.app.screen.height);
    this.dust = new Dust(this.textures.particles.spark);
    this.banner = new WinBanner();

    this.wheelHolder.addChild(this.wheel);
    this.world.addChild(this.wheelHolder, this.table);
    // Inside the shaken world: wheel, table, then the dimmer, with strike plates and the
    // player's own chips above it so struck numbers and live bets burn through the dark.
    this.world.addChild(this.lightning.dimmer, this.plates, this.table.chipLayer);
    this.room.addChild(this.bg);
    this.room.eventMode = 'none';
    this.app.stage.addChild(this.room, this.dust, this.world, this.flyLayer, this.lightning, this.particles, this.banner);
    this.lightning.dimmer.alpha = 0;
    this.lightning.dimmer.eventMode = 'none';
    this.applyQuality(this.quality);

    // The classic look is made of renders: give them a moment to arrive so the first frame is the
    // finished scene. On a slow line the drawn table and wheel start the game and are swapped later.
    if (TABLE_ART) await Promise.race([this.loadClassicArt(), wait(3500)]);
    if (this.isDestroyed()) return;

    this.ready = true;
    this.app.renderer.on('resize', () => this.relayout());
    this.relayout();

    let fpsAcc = 0,
      fpsFrames = 0,
      slowSamples = 0,
      samples = 0;
    const auto = !new URLSearchParams(location.search).has('noauto');
    this.app.ticker.add((t) => {
      const dt = Math.min(t.deltaMS / 1000, 0.1);
      this.wheel.update();
      this.particles.update(dt);
      if (this.dust.visible) this.dust.update(dt);
      fpsAcc += t.elapsedMS;
      fpsFrames++;
      if (fpsAcc > 500) {
        this.fps = Math.round((fpsFrames * 1000) / fpsAcc);
        fpsAcc = 0;
        fpsFrames = 0;
        // Quality governor: three seconds under 42 fps (after warm-up) switches to Lite, once.
        if (auto && this.quality === 'high' && ++samples > 6) {
          slowSamples = this.fps < 42 ? slowSamples + 1 : 0;
          if (slowSamples >= 6) {
            slowSamples = 0;
            this.cb.onSlowDevice?.();
          }
        }
      }
    });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.loadExtras();
  }

  /**
   * Everything the first round does not need arrives after the first frame: the rendered wheel
   * (the vector one is already on screen), the Spine runtime with its coin, and the sounds.
   */
  private loadExtras() {
    if (!TABLE_ART) {
      const dpr = this.resolutionFor(this.quality);
      loadWheelTextures(dpr * this.layout.wheel.r <= WHEEL_SMALL_UNTIL)
        .then((tex) => {
          if (!this.destroyed) this.wheel.useRenders(tex);
        })
        .catch((err: unknown) => console.warn('Wheel renders not loaded, keeping the vector wheel', err));
    }
    idle(() => {
      sfx.preload();
      import('./spineCoin')
        .then((m) => m.loadCoin(this.app.renderer))
        .then((coin) => {
          if (!this.destroyed) this.banner.setCoin(coin);
        })
        .catch((err: unknown) => console.warn('Spine coin not loaded, continuing without it', err));
    });
  }

  /** Floor, the table for this orientation and the wheel, in parallel. */
  private async loadClassicArt() {
    const L = computeLayout(this.app.screen.width, this.app.screen.height);
    const dpr = this.resolutionFor(this.quality);
    const quiet = (job: Promise<unknown>) => job.catch((err: unknown) => console.warn('Render not loaded, drawing that part instead', err));
    await Promise.all([
      quiet(
        loadFloorTexture(L.orientation === 'portrait' || this.quality === 'low').then((t) => {
          this.floorTexture = t;
        }),
      ),
      quiet(this.loadTable(L)),
      quiet(
        loadWheelTextures(dpr * L.wheel.r <= WHEEL_SMALL_UNTIL).then((tex) => {
          if (!this.destroyed) this.wheel.useRenders(tex);
        }),
      ),
      // rendered chips replace the drawn ones; stacks pick them up on the next table build
      quiet(
        loadChipTextures().then((chips) => {
          Object.assign(this.textures.chips, chips);
        }),
      ),
    ]);
    if (this.ready && !this.destroyed) this.relayout(); // arrived after the first frame
  }

  private async loadTable(L: Layout) {
    const image = L.table.image;
    if (!TABLE_ART || !image || this.tablesRequested.has(L.orientation)) return;
    this.tablesRequested.add(L.orientation);
    const small = image.w * this.resolutionFor(this.quality) <= TABLE_ART[L.orientation].w * 0.6;
    const texture = await loadTableTexture(L.orientation, small);
    if (!this.destroyed) this.table.setArt(L.orientation, texture);
  }

  private onVisibility = () => {
    // Don't burn battery in a hidden tab; the round clock lives on the server anyway.
    if (document.hidden) this.app.ticker.stop();
    else this.app.ticker.start();
  };

  private resolutionFor(q: 'high' | 'low') {
    return q === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  }

  applyQuality(q: 'high' | 'low') {
    this.quality = q;
    if (!this.ready) return;
    const res = this.resolutionFor(q);
    if (this.app.renderer.resolution !== res) {
      this.app.renderer.resize(this.app.screen.width, this.app.screen.height, res);
    }
    this.dust.visible = q === 'high';
    if (q === 'high') {
      this.particles.budget = 420;
      if (this.plateGlow) this.plates.filters = [this.plateGlow];
      else if (!this.glowRequested) {
        // the glow shader is HD-only, so Lite devices never download it
        this.glowRequested = true;
        import('pixi-filters/glow')
          .then(({ GlowFilter }) => {
            this.plateGlow = new GlowFilter({ distance: 14, outerStrength: 2.2, innerStrength: 0, color: PALETTE.shard, quality: 0.2 });
            if (this.quality === 'high' && !this.destroyed) this.plates.filters = [this.plateGlow];
          })
          .catch(() => {
            this.glowRequested = false;
          });
      }
    } else {
      this.plates.filters = null;
      this.particles.budget = 90;
    }
  }

  private relayout() {
    const { width, height } = this.app.screen;
    if (width < 10 || height < 10) return;
    this.layout = computeLayout(width, height);
    const L = this.layout;
    if (L.table.image && !this.tablesRequested.has(L.orientation)) {
      // the device was turned: fetch the other table, keep playing on the drawn one meanwhile
      this.loadTable(L)
        .then(() => {
          if (!this.destroyed) this.relayout();
        })
        .catch(() => undefined);
    }

    this.drawRoom(width, height, L);
    this.room.cacheAsTexture({ resolution: 1, antialias: true });
    this.room.updateCacheTexture();

    this.table.cacheResolution = this.app.renderer.resolution;
    this.table.build(L, this.bets, this.strikes);
    this.applyQuality(this.quality);
    this.placeWheel(this.wheelFocused && L.orientation === 'portrait', false);
    this.lightning.resize(width, height);
    this.particles.resize(width, height);
    // dust hangs in the lamp light over the wheel
    this.dust.place(new Rectangle(L.wheel.cx - L.wheel.r * 2.4, L.play.y, L.wheel.r * 4.8, L.wheel.r * 2.6));
    this.banner.position.set(width / 2, L.orientation === 'portrait' ? L.play.y + L.play.h * 0.42 : L.wheel.cy + L.wheel.r * 0.12);
  }

  /** The room: a spotlight over the wheel, a crystal lattice on the wall, darkness at the edges. */
  private drawRoom(width: number, height: number, L: Layout) {
    const T = THEME;
    const g = this.bg.clear();
    if (this.floorTexture) {
      this.drawFloor(width, height, L, this.floorTexture);
      return;
    }
    g.rect(0, 0, width, height).fill(T.room[2]);
    const spot = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: T.room[0] },
        { offset: 0.5, color: T.room[1] },
        { offset: 1, color: T.room[2] },
      ],
    });
    const rx = Math.max(width * 0.75, L.wheel.r * 3),
      ry = height * 0.85;
    g.ellipse(L.wheel.cx, L.wheel.cy, rx, ry).fill(spot);
    // hexagonal lattice, brighter near the light
    const s = Math.max(26, Math.min(width, height) * 0.045);
    const w = Math.sqrt(3) * s;
    for (let row = -1; row * s * 1.5 < height + s; row++) {
      for (let col = -1; col * w < width + w; col++) {
        const x = col * w + (row % 2 ? w / 2 : 0),
          y = row * s * 1.5;
        const d = Math.hypot((x - L.wheel.cx) / width, (y - L.wheel.cy) / height);
        const alpha = Math.max(0, 0.085 - d * 0.11);
        if (alpha < 0.008) continue;
        g.regularPoly(x, y, s * 0.94, 6, 0).stroke({ width: 1, color: T.lattice, alpha });
      }
    }
  }

  /** The rendered floor, lit where the wheel stands and falling into darkness at the edges. */
  private drawFloor(width: number, height: number, L: Layout, texture: Texture) {
    if (!this.floor) {
      this.floor = new Sprite(texture);
      this.floor.anchor.set(0.5);
      this.room.addChildAt(this.floor, 0);
    }
    this.floor.scale.set(Math.max(width / texture.width, height / texture.height) * 1.04);
    this.floor.position.set(width / 2, height / 2);
    const radial = (stops: [number, string][], outerRadius = 0.5) =>
      new FillGradient({
        type: 'radial',
        center: { x: 0.5, y: 0.5 },
        innerRadius: 0,
        outerCenter: { x: 0.5, y: 0.5 },
        outerRadius,
        colorStops: stops.map(([offset, color]) => ({ offset, color })),
      });
    const g = this.bg;
    const { wheel } = L;
    g.ellipse(wheel.cx, wheel.cy + wheel.r * 0.4, Math.max(width * 0.5, wheel.r * 3), wheel.r * 2.4).fill(
      radial([
        [0, 'rgba(255,250,240,0.2)'],
        [0.5, 'rgba(255,250,240,0.07)'],
        [1, 'rgba(255,250,240,0)'],
      ]),
    );
    g.rect(0, 0, width, height).fill(
      radial(
        [
          [0, 'rgba(0,0,0,0)'],
          [0.5, 'rgba(0,0,0,0.18)'],
          [1, 'rgba(0,0,0,0.78)'],
        ],
        0.74,
      ),
    );
    const t = L.table.image;
    if (t) {
      // the table's shadow on the floor
      g.ellipse(t.x + t.w / 2, t.y + t.h * 0.6, t.w * 0.54, t.h * 0.6).fill(
        radial([
          [0, 'rgba(0,0,0,0.8)'],
          [0.8, 'rgba(0,0,0,0.55)'],
          [1, 'rgba(0,0,0,0)'],
        ]),
      );
    }
  }

  private placeWheel(focus: boolean, animate: boolean) {
    const L = this.layout;
    const target = focus ? L.wheelFocus : L.wheel;
    const s = target.r / Wheel.DESIGN_RADIUS;
    if (animate && !reducedMotion()) {
      gsap.to(this.wheelHolder, { x: target.cx, y: target.cy, duration: 0.6, ease: 'power3.inOut' });
      gsap.to(this.wheelHolder.scale, { x: s, y: s, duration: 0.6, ease: 'power3.inOut' });
      gsap.to([this.table, this.plates, this.table.chipLayer], { alpha: focus ? 0.22 : 1, duration: 0.5 });
    } else {
      this.wheelHolder.position.set(target.cx, target.cy);
      this.wheelHolder.scale.set(s);
      for (const c of [this.table, this.plates, this.table.chipLayer]) c.alpha = focus ? 0.22 : 1;
    }
    // While focused the wheel draws above the table layers.
    this.world.setChildIndex(this.wheelHolder, focus ? this.world.children.length - 1 : 0);
  }

  // ---------- presentation API used by the controller ----------

  setBets(bets: Bets) {
    this.bets = bets;
    if (this.ready) this.table.setBets(bets);
  }

  setBettingOpen(open: boolean) {
    if (this.ready) this.table.setInteractive(open);
  }

  /** A chip flies from the rack to the spot it was dropped on. */
  flyChip(key: BetKey, value: ChipValue) {
    const to = this.table.chipAnchor(key);
    if (!to || reducedMotion()) return;
    const tex = this.textures.chips[value];
    const { width, height } = this.app.screen;
    const chip = new Sprite(tex);
    chip.anchor.set(0.5);
    chip.setSize(34);
    chip.position.set(width / 2, height - 40);
    this.flyLayer.addChild(chip);
    gsap.to(chip, { x: to.x, y: to.y, duration: 0.22, ease: 'power2.out', onComplete: () => chip.destroy() });
  }

  roundOpened() {
    this.strikes = [];
    this.table.clearRound();
    this.wheel.clearStrikes();
    this.banner.hide();
    this.lightning.dim(false);
    if (this.wheelFocused) {
      this.wheelFocused = false;
      this.placeWheel(false, true);
    }
  }

  async playStrikes(strikes: Strike[], onReveal?: (shown: number) => void) {
    this.strikes = strikes;
    this.wheel.setStrikes(strikes);
    this.lightning.dim(true);
    // The crystal on the wheel gathers light, then throws it at the numbers.
    const lead = TIMING.strikeLead / 1000;
    const crystal = !this.wheelFocused;
    if (crystal) this.lightning.charge(this.wheel.gemPoint(), lead, this.wheelHolder.scale.x);
    sfx.play('charge', lead);
    sfx.tension(1, lead);
    await wait(TIMING.strikeLead);
    for (let i = 0; i < strikes.length; i++) {
      const s = strikes[i];
      const intensity = 0.8 + Math.min(1, s.mult / 500) * 0.7;
      const at = this.table.chipAnchor(`n:${s.number}`);
      if (!at) continue;
      const cx = at.x,
        cy = at.y;
      this.lightning.strike(cx, cy, intensity, crystal ? this.wheel.gemPoint() : undefined);
      sfx.play('strike', intensity);
      this.shake(4 + intensity * 4);
      gsap.delayedCall(0.06, () => {
        this.table.addPlate(s);
        this.wheel.revealMarker(i);
        onReveal?.(i + 1);
        sfx.play('shatter', intensity);
        this.particles.burst(cx, cy, { kind: 'shard', count: 14, speed: 420, tint: PALETTE.shard, gravity: 300, scale: 0.6 });
        this.particles.burst(cx, cy, { kind: 'spark', count: 10, speed: 260, tint: 0xffffff, scale: 0.5 });
      });
      await wait(TIMING.strikeEach);
    }
    await wait(TIMING.strikeTail * 0.5);
    this.lightning.release();
    sfx.tension(0, 1.2);
    this.lightning.dim(false);
  }

  async spin(number: number, spinMs: number) {
    if (this.layout.orientation === 'portrait') {
      this.wheelFocused = true;
      this.placeWheel(true, true);
    }
    if (reducedMotion()) {
      await wait(Math.min(1200, spinMs));
      this.wheel.settleOn(number);
    } else {
      sfx.startRoll(spinMs);
      await this.wheel.spinTo(number, spinMs);
    }
    sfx.play('land');
    const p = this.wheel.pocketPoint(number, 114);
    this.particles.burst(p.x, p.y, { kind: 'spark', count: 16, speed: 180, tint: PALETTE.champagne, scale: 0.45 });
    this.table.showResult(number);
  }

  async payout(amount: Cents, stake: Cents, winningKeys: Set<string>, result: number): Promise<Tier | null> {
    this.table.resolveChips(winningKeys);
    if (stake > 0) gsap.delayedCall(0.25, () => sfx.play(winningKeys.size ? 'collect' : 'sweep'));
    if (this.wheelFocused) {
      this.wheelFocused = false;
      this.placeWheel(false, true);
    }
    if (amount <= 0) {
      if (stake > 0) sfx.play('lose');
      return null;
    }
    const L = this.layout;
    const scale = Math.min(1, (L.width * 0.88) / BANNER_W, (L.play.h * 0.5) / BANNER_H);
    // A big win escalates while it counts: each tier it passes lands with coins, a shake and a
    // fanfare, and the room dims so the banner owns the screen.
    const t = await this.banner.show(amount, stake, scale, result, {
      onTick: () => sfx.play('tick'),
      onTier: (reached) => {
        if (reached === 'big') this.lightning.dim(true);
        sfx.play('bigwin');
        this.particles.shower(reached === 'big' ? 40 : reached === 'mega' ? 60 : 90);
        this.shake(reached === 'big' ? 8 : 14);
      },
    });
    if (t === 'win') sfx.play('win');
    else gsap.delayedCall(1.4, () => this.lightning.dim(false));
    const c = this.banner.position;
    this.particles.burst(c.x, c.y, { kind: 'coin', count: t === 'win' ? 18 : 40, speed: 520, gravity: 1100, up: true });
    return t;
  }

  private shake(px: number) {
    if (reducedMotion()) return;
    gsap.killTweensOf(this.world.position);
    gsap.fromTo(
      this.world.position,
      { x: (Math.random() - 0.5) * px, y: -px * 0.6 },
      { x: 0, y: 0, duration: 0.32, ease: 'elastic.out(1.2, 0.35)' },
    );
  }

  destroy() {
    this.destroyed = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    void this.initPromise?.then(() => this.app.destroy({ removeView: true, releaseGlobalResources: true }, { children: true }));
  }
}
