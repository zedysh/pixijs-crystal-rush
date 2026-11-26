// Win presentation: Spine coin, tier title and an accelerating BitmapText count-up.
// Tiers escalate by stake multiple; the count-up can be skipped with a tap.
import { BitmapText, Container, Graphics, Text } from 'pixi.js';
import { Spine } from '@esotericsoftware/spine-pixi-v8';
import gsap from 'gsap';
import { PALETTE, WIN_TIERS } from '../constants';
import { BITMAP_FONT, FONT_DISPLAY } from './textures';

export type Tier = 'win' | 'big' | 'mega' | 'epic';
export const tierFor = (amount: number, stake: number): Tier => {
  const x = stake > 0 ? amount / stake : 0;
  return x >= WIN_TIERS.epic ? 'epic' : x >= WIN_TIERS.mega ? 'mega' : x >= WIN_TIERS.big ? 'big' : 'win';
};
const TITLES: Record<Tier, string> = { win: 'You win', big: 'Big win', mega: 'Mega win', epic: 'Epic win' };
const COUNT_MS: Record<Tier, number> = { win: 1100, big: 2600, mega: 3600, epic: 4600 };

export class WinBanner extends Container {
  private backdrop = new Graphics();
  private title: Text;
  private amount: BitmapText;
  private coin: Spine | null = null;
  private tween: gsap.core.Tween | null = null;
  private counter = { v: 0 };

  constructor(coin: Spine | null) {
    super();
    this.title = new Text({
      text: '',
      style: { fontFamily: FONT_DISPLAY, fontWeight: '800', fontSize: 30, fill: PALETTE.quartz, letterSpacing: 1 },
      resolution: 2,
    });
    this.title.anchor.set(0.5);
    this.amount = new BitmapText({ text: '0.00', style: { fontFamily: BITMAP_FONT, fontSize: 64 } });
    this.amount.anchor.set(0.5);
    this.amount.tint = PALETTE.champagne;
    this.addChild(this.backdrop);
    if (coin) {
      this.coin = coin;
      this.addChild(coin);
    }
    this.addChild(this.title, this.amount);
    this.visible = false;
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointertap', () => this.skip());
  }

  private layoutFor(scale: number) {
    this.backdrop.clear()
      .roundRect(-210, -96, 420, 192, 28).fill({ color: 0x0d0719, alpha: 0.82 })
      .stroke({ width: 1.5, color: PALETTE.champagne, alpha: 0.6 });
    this.title.position.set(0, -28);
    this.amount.position.set(0, 34);
    if (this.coin) {
      this.coin.position.set(0, -98);
      this.coin.scale.set(0.34);
    }
    this.scale.set(scale);
  }

  show(amount: number, stake: number, scale: number, onTick?: () => void): Promise<Tier> {
    const tier = tierFor(amount, stake);
    this.layoutFor(scale);
    this.title.text = TITLES[tier];
    this.title.style.fill = tier === 'win' ? PALETTE.quartz : PALETTE.shard;
    this.counter.v = 0;
    this.amount.text = '0.00';
    this.visible = true;
    this.alpha = 0;
    this.coin?.state.setAnimation(0, 'animation', true);
    gsap.to(this, { alpha: 1, duration: 0.2 });
    gsap.fromTo(this.scale, { x: scale * 0.6, y: scale * 0.6 }, { x: scale, y: scale, duration: 0.45, ease: 'back.out(2.2)' });
    return new Promise((resolve) => {
      let last = -1;
      this.tween = gsap.to(this.counter, {
        v: amount,
        duration: COUNT_MS[tier] / 1000,
        ease: tier === 'win' ? 'power2.out' : 'power1.in',
        onUpdate: () => {
          this.amount.text = this.counter.v.toFixed(2);
          const step = Math.floor(this.counter.v / Math.max(1, amount / 24));
          if (step !== last) { last = step; onTick?.(); }
        },
        onComplete: () => {
          this.amount.text = amount.toFixed(2);
          gsap.fromTo(this.amount.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
          resolve(tier);
        },
      });
    });
  }

  skip() {
    if (this.tween && this.tween.isActive()) this.tween.progress(1);
  }

  hide() {
    this.tween?.kill();
    gsap.to(this, { alpha: 0, duration: 0.25, onComplete: () => { this.visible = false; } });
  }
}
