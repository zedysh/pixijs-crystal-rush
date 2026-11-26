// Textures generated at runtime from vector art: chips and one particle atlas.
// Generated once per renderer, so the whole game ships with zero image files besides Spine.
import { BitmapFont, Container, Graphics, Rectangle, Text, Texture, type Renderer } from 'pixi.js';
import { CHIP_COLORS, CHIP_VALUES, type ChipValue } from '../constants';

export const FONT_DISPLAY = 'Unbounded';
export const FONT_UI = 'Hanken Grotesk';
export const BITMAP_FONT = 'CrystalDigits';

export interface GameTextures {
  chips: Record<ChipValue, Texture>;
  particles: { coin: Texture; shard: Texture; spark: Texture };
}

const CHIP_SIZE = 96;

function chipArt(value: ChipValue): Container {
  const c = CHIP_COLORS[value];
  const R = CHIP_SIZE / 2;
  const root = new Container();
  const g = new Graphics();
  g.circle(R, R, R - 1).fill(c.face).stroke({ width: 2, color: 0x000000, alpha: 0.25, alignment: 1 });
  // Edge inserts: six notches around the rim, the read of a real casino chip.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.save();
    g.rotateTransform(a).translateTransform(R, R);
    g.roundRect(-7, -R + 3, 14, 15, 3).fill({ color: c.edge, alpha: 0.95 });
    g.restore();
  }
  g.circle(R, R, R * 0.66).fill({ color: 0x000000, alpha: 0.12 });
  g.circle(R, R, R * 0.62).fill(c.face).stroke({ width: 2, color: c.edge, alpha: 0.8 });
  // a faceted gem motif in the centre, tying chips to the crystal theme
  g.regularPoly(R, R, R * 0.22, 6, Math.PI / 6).fill({ color: c.edge, alpha: 0.22 });
  root.addChild(g);
  const label = value < 1 ? '½' : String(value);
  const t = new Text({
    text: label,
    style: { fontFamily: FONT_DISPLAY, fontWeight: '700', fontSize: value >= 100 ? 24 : 28, fill: c.text },
  });
  t.anchor.set(0.5);
  t.position.set(R, R + 1);
  root.addChild(t);
  return root;
}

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

export const chipFor = (amount: number): ChipValue => {
  let pick: ChipValue = CHIP_VALUES[0];
  for (const v of CHIP_VALUES) if (amount >= v) pick = v;
  return pick;
};

export const formatShort = (v: number): string => {
  if (v >= 1000) return `${Math.round(v / 100) / 10}K`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
};
