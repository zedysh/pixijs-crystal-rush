// Win presentation: Spine coin, tier title, an accelerating BitmapText count-up and the winning
// number with its colour and parity. Tiers escalate by stake multiple; a tap skips the count-up.
import { BitmapText, Container, FillGradient, Graphics, Text } from 'pixi.js';
import type { Spine } from '@esotericsoftware/spine-pixi-v8';
import gsap from 'gsap';
import { PALETTE, THEME } from './theme';
import { formatCents } from '../engine/money';
import { type Tier, tierFor } from '../game/winTier';
import { colorOf } from '../engine/rules';
import { BITMAP_FONT, FONT_DISPLAY, FONT_UI } from './textures';

const TITLES: Record<Tier, string> = { win: 'You win', big: 'Big win', mega: 'Mega win', epic: 'Epic win' };
const COUNT_MS: Record<Tier, number> = { win: 1100, big: 2600, mega: 4200, epic: 5800 };
const RANK: Record<Tier, number> = { win: 0, big: 1, mega: 2, epic: 3 };

/** Callbacks for sound, so the banner itself stays silent and reusable. */
export interface WinHooks {
  /** Fires about 24 times during the count, for the tick sound. */
  onTick?: () => void;
  /** Fires when the count enters a big-win tier, including the first one. */
  onTier?: (tier: Tier) => void;
}

/** "Red odd", "Black even" or "Zero": how a result is read out under the amount. */
export const describeNumber = (n: number) => (n === 0 ? 'Zero' : `${colorOf(n) === 'red' ? 'Red' : 'Black'} ${n % 2 ? 'odd' : 'even'}`);

/** Banner size in design pixels; the scene scales the banner to fit the screen. */
export const BANNER_W = 440;
export const BANNER_H = 236;

/**
 * The win panel: Spine coin, tier title, a counting amount and the winning number.
 * Amounts are whole cents; the tier comes from `tierFor(amount, stake)`.
 */
export class WinBanner extends Container {
  private backdrop = new Graphics();
  private title: Text;
  private amount: BitmapText;
  private tile = new Graphics();
  private tileNum: BitmapText;
  private desc: Text;
  private resultRow = new Container();
  private coin: Spine | null = null;
  private tween: gsap.core.Tween | null = null;
  private counter = { v: 0 };

  constructor() {
    super();
    this.title = new Text({
      text: '',
      style: { fontFamily: FONT_DISPLAY, fontWeight: '800', fontSize: 28, fill: PALETTE.quartz, letterSpacing: 1 },
      resolution: 2,
    });
    this.title.anchor.set(0.5);
    this.amount = new BitmapText({ text: '0.00', style: { fontFamily: BITMAP_FONT, fontSize: 62 } });
    this.amount.anchor.set(0.5);
    this.amount.tint = PALETTE.champagne;
    this.tileNum = new BitmapText({ text: '0', style: { fontFamily: BITMAP_FONT, fontSize: 20 } });
    this.tileNum.anchor.set(0.5);
    this.desc = new Text({
      text: '',
      style: { fontFamily: FONT_UI, fontWeight: '700', fontSize: 19, fill: PALETTE.quartz },
      resolution: 2,
    });
    this.desc.anchor.set(0, 0.5);
    this.resultRow.addChild(this.tile, this.tileNum, this.desc);

    // glossy dark panel
    const panel = new FillGradient({
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x2a2140 },
        { offset: 0.48, color: 0x0e0919 },
        { offset: 1, color: 0x05030a },
      ],
    });
    this.backdrop
      .roundRect(-BANNER_W / 2 + 4, -BANNER_H / 2 + 10, BANNER_W, BANNER_H, 22)
      .fill({ color: 0x000000, alpha: 0.45 })
      .roundRect(-BANNER_W / 2, -BANNER_H / 2, BANNER_W, BANNER_H, 22)
      .fill(panel)
      .stroke({ width: 2, color: PALETTE.champagne, alpha: 0.85 })
      .roundRect(-BANNER_W / 2 + 6, -BANNER_H / 2 + 6, BANNER_W - 12, BANNER_H * 0.42, 16)
      .fill({ color: 0xffffff, alpha: 0.05 });
    this.backdrop.alpha = 0.95;

    this.addChild(this.backdrop);
    this.title.position.set(0, -52);
    this.amount.position.set(0, 6);
    this.resultRow.position.set(0, 76);
    this.addChild(this.title, this.amount, this.resultRow);
    this.visible = false;
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointertap', () => this.skip());
  }

  /** The Spine coin arrives after the first frame; the banner works without it until then. */
  setCoin(coin: Spine) {
    this.coin = coin;
    coin.position.set(0, -BANNER_H / 2 - 6);
    coin.scale.set(0.3);
    this.addChildAt(coin, 1);
    if (this.visible) coin.state.setAnimation(0, 'animation', true);
  }

  private setResult(n: number) {
    const c = colorOf(n);
    const color = c === 'red' ? THEME.red : c === 'green' ? THEME.green : THEME.black;
    this.tileNum.text = String(n);
    this.desc.text = describeNumber(n);
    const tileW = 38,
      gap = 12;
    const total = tileW + gap + this.desc.width;
    const x0 = -total / 2;
    this.tile.clear().roundRect(x0, -19, tileW, 38, 7).fill(color).stroke({ width: 1.5, color: 0xffffff, alpha: 0.55 });
    this.tileNum.position.set(x0 + tileW / 2, 0);
    this.desc.position.set(x0 + tileW + gap, 0);
  }

  /**
   * Count a win up. A big win escalates as it counts: the title starts at "Big win" and becomes
   * "Mega win" and "Epic win" when the counter passes each threshold. Resolves with the final tier.
   */
  show(amount: number, stake: number, scale: number, result: number, hooks: WinHooks = {}): Promise<Tier> {
    const final = tierFor(amount, stake);
    let shown: Tier = 'win';
    this.title.text = TITLES.win;
    this.title.style.fill = final === 'win' ? PALETTE.quartz : PALETTE.shard;
    this.setResult(result);
    this.counter.v = 0;
    this.amount.text = '0.00';
    this.visible = true;
    this.alpha = 0;
    this.coin?.state.setAnimation(0, 'animation', true);
    gsap.killTweensOf(this);
    gsap.to(this, { alpha: 1, duration: 0.2 });
    gsap.fromTo(this.scale, { x: scale * 0.6, y: scale * 0.6 }, { x: scale, y: scale, duration: 0.45, ease: 'back.out(2.2)' });
    const enter = (tier: Tier) => {
      if (RANK[tier] <= RANK[shown]) return;
      shown = tier;
      this.title.text = TITLES[tier];
      gsap.fromTo(this.title.scale, { x: 1.7, y: 1.7 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2.5)', overwrite: true });
      hooks.onTier?.(tier);
    };
    if (final !== 'win') enter('big'); // a big win is announced as one from the first frame
    return new Promise((resolve) => {
      let last = -1;
      this.tween = gsap.to(this.counter, {
        v: amount,
        duration: COUNT_MS[final] / 1000,
        ease: final === 'win' ? 'power2.out' : 'power1.in',
        onUpdate: () => {
          const v = this.counter.v;
          this.amount.text = formatCents(Math.round(v));
          if (final !== 'win') enter(tierFor(v, stake));
          const step = Math.floor(v / Math.max(1, amount / 24));
          if (step !== last) {
            last = step;
            hooks.onTick?.();
          }
        },
        onComplete: () => {
          this.amount.text = formatCents(amount);
          gsap.fromTo(this.amount.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
          resolve(final);
        },
      });
    });
  }

  /** Jump the count-up to its final amount. The promise from `show` resolves as usual. */
  skip() {
    if (this.tween && this.tween.isActive()) this.tween.progress(1);
  }

  /** Fade out and stop any running count. */
  hide() {
    this.tween?.kill();
    gsap.killTweensOf(this);
    gsap.to(this, {
      alpha: 0,
      duration: 0.25,
      onComplete: () => {
        this.visible = false;
      },
    });
  }
}
