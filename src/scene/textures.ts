// Textures generated at runtime from vector art: chips and one particle atlas.
// Generated once per renderer, so the whole game ships with zero image files besides Spine.
import { BitmapFont, Container, Graphics, Rectangle, Text, Texture, type Renderer } from 'pixi.js';
import { CHIP_COLORS } from './theme';
import { CHIP_VALUES, type ChipValue } from '../engine/rules';
import { type Cents, formatChip } from '../engine/money';

/** Font family names, as loaded through CSS by @fontsource. */
export const FONT_DISPLAY = 'Unbounded';
export const FONT_UI = 'Hanken Grotesk';
/** Name of the glyph atlas built by `installBitmapFont`, used for every number that changes. */
export const BITMAP_FONT = 'CrystalDigits';

/** Textures generated at start-up. `chips` is keyed by denomination in cents and is replaced by renders when they load. */
export interface GameTextures {
  chips: Record<ChipValue, Texture>;
  particles: { coin: Texture; shard: Texture; spark: Texture };
}

const CHIP_SIZE = 96;

const shade = (color: number, k: number) => {
  const r = Math.round(((color >> 16) & 255) * k),
    g = Math.round(((color >> 8) & 255) * k),
    b = Math.round((color & 255) * k);
  return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
};

/** A clay casino chip seen from above: edge inserts, moulded ring, inlay and a bevel light. */
function chipArt(value: ChipValue): Container {
  const c = CHIP_COLORS[value];
  const R = CHIP_SIZE / 2;
  const root = new Container();
  const g = new Graphics();
  g.circle(R, R, R - 1).fill(shade(c.face, 0.72));
  g.circle(R, R, R - 3).fill(c.face);
  // eight edge inserts
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.save();
    g.rotateTransform(a).translateTransform(R, R);
    g.poly([-7.5, -R + 2, 7.5, -R + 2, 6, -R + 15, -6, -R + 15]).fill(c.edge);
    g.restore();
  }
  // moulded ring with pips
  g.circle(R, R, R * 0.7).fill(shade(c.face, 0.8));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
    g.circle(R + Math.cos(a) * R * 0.635, R + Math.sin(a) * R * 0.635, 1.7).fill({ color: c.edge, alpha: 0.9 });
  }
  // inlay
  g.circle(R, R, R * 0.56)
    .fill(shade(c.face, 1.08))
    .stroke({ width: 2, color: c.edge, alpha: 0.95 });
  // bevel: light from the upper left, shadow on the lower right
  g.arc(R, R, R - 4.5, Math.PI * 1.05, Math.PI * 1.6).stroke({ width: 3, color: 0xffffff, alpha: 0.38, cap: 'round' });
  g.arc(R, R, R - 4.5, Math.PI * 0.05, Math.PI * 0.6).stroke({ width: 3, color: 0x000000, alpha: 0.22, cap: 'round' });
  g.circle(R, R, R - 1).stroke({ width: 1.5, color: 0x000000, alpha: 0.35, alignment: 1 });
  root.addChild(g);
  const label = formatChip(value);
  const t = new Text({
    text: label,
    style: { fontFamily: FONT_DISPLAY, fontWeight: '800', fontSize: label.length >= 3 ? 23 : 28, fill: c.text },
  });
  t.anchor.set(0.5);
  t.position.set(R, R + 1);
  root.addChild(t);
  return root;
}

/** Draw the vector chips and the particle atlas once and bake them to textures. */
export function createTextures(renderer: Renderer): GameTextures {
  const chips = {} as Record<ChipValue, Texture>;
  for (const v of CHIP_VALUES) {
    const art = chipArt(v);
    chips[v] = renderer.generateTexture({ target: art, resolution: 2, antialias: true, frame: new Rectangle(0, 0, CHIP_SIZE, CHIP_SIZE) });
    art.destroy({ children: true });
  }

  // One atlas for every particle so a single ParticleContainer can draw all of them.
  const atlas = new Graphics();
  // coin (0..32)
  atlas.circle(16, 16, 15).fill(0xf2c879).stroke({ width: 2, color: 0xfff3d6, alignment: 1 });
  atlas.circle(16, 16, 9).stroke({ width: 2, color: 0xc99a45 });
  // shard (32..64): a sharp crystal splinter
  atlas.poly([48, 1, 56, 18, 48, 31, 41, 16]).fill(0xffffff);
  // spark (64..96): soft four-point star
  atlas.star(80, 16, 4, 15, 3.5).fill(0xffffff);
  atlas.circle(80, 16, 4).fill(0xffffff);
  const sheet = renderer.generateTexture({ target: atlas, resolution: 2, antialias: true, frame: new Rectangle(0, 0, 96, 32) });
  atlas.destroy();
  const frame = (x: number) => new Texture({ source: sheet.source, frame: new Rectangle(x, 0, 32, 32) });

  return { chips, particles: { coin: frame(0), shard: frame(32), spark: frame(64) } };
}

/** Pre-build the glyph atlas for every number we ever count up, so the first win doesn't hitch. */
export function installBitmapFont() {
  BitmapFont.install({
    name: BITMAP_FONT,
    style: { fontFamily: FONT_DISPLAY, fontWeight: '700', fontSize: 64, fill: 0xffffff },
    chars: [['0', '9'], '.,×+-KM€ '],
    resolution: 2,
  });
}

/** The largest chip that fits into an amount: the face a stack of that size shows. */
export const chipFor = (amount: Cents): ChipValue => {
  let pick: ChipValue = CHIP_VALUES[0];
  for (const v of CHIP_VALUES) if (amount >= v) pick = v;
  return pick;
};
