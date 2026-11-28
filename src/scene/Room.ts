/**
 * The backdrop behind the wheel and the table. It never animates, so the scene flattens it to a
 * single texture (`cacheAsTexture`) and it costs one quad per frame however much is drawn here.
 *
 * Two looks: a rendered floor with a pool of lamp light (classic), or a drawn room with a
 * spotlight and a hexagonal lattice (crystal, and the classic fallback while the floor loads).
 */
import { Container, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js';
import type { Layout } from './layout';
import { THEME } from './theme';

/** A radial gradient across the bounding box of whatever it fills. Stops are [offset 0..1, CSS colour]. */
const radial = (stops: [offset: number, color: string | number][], outerRadius = 0.5) =>
  new FillGradient({
    type: 'radial',
    center: { x: 0.5, y: 0.5 },
    innerRadius: 0,
    outerCenter: { x: 0.5, y: 0.5 },
    outerRadius,
    colorStops: stops.map(([offset, color]) => ({ offset, color })),
  });

/** The static backdrop. See the file header for the two looks. */
export class Room extends Container {
  private readonly light = new Graphics();
  private floor: Sprite | null = null;
  private floorTexture: Texture | null = null;

  constructor() {
    super();
    this.addChild(this.light);
    this.eventMode = 'none';
  }

  /** Switch from the drawn room to the rendered floor. Takes effect at the next `draw`. */
  setFloor(texture: Texture): void {
    this.floorTexture = texture;
  }

  /** Redraw for a canvas size (CSS pixels) and refresh the cached texture. */
  draw(width: number, height: number, layout: Layout): void {
    this.light.clear();
    if (this.floorTexture) this.drawFloor(width, height, layout, this.floorTexture);
    else this.drawLattice(width, height, layout);
    this.cacheAsTexture({ resolution: 1, antialias: true });
    this.updateCacheTexture();
  }

  /** A spotlight over the wheel, a hexagonal lattice on the wall, darkness at the edges. */
  private drawLattice(width: number, height: number, { wheel }: Layout): void {
    const g = this.light;
    g.rect(0, 0, width, height).fill(THEME.room[2]);
    g.ellipse(wheel.cx, wheel.cy, Math.max(width * 0.75, wheel.r * 3), height * 0.85).fill(
      radial([
        [0, THEME.room[0]],
        [0.5, THEME.room[1]],
        [1, THEME.room[2]],
      ]),
    );
    // Pointy-top hexagons: `side` is the edge length, columns are √3 sides apart, odd rows shift half a column.
    const side = Math.max(26, Math.min(width, height) * 0.045);
    const column = Math.sqrt(3) * side;
    for (let row = -1; row * side * 1.5 < height + side; row++) {
      for (let col = -1; col * column < width + column; col++) {
        const x = col * column + (row % 2 ? column / 2 : 0);
        const y = row * side * 1.5;
        // brighter near the light, gone a little way out
        const distance = Math.hypot((x - wheel.cx) / width, (y - wheel.cy) / height);
        const alpha = Math.max(0, 0.085 - distance * 0.11);
        if (alpha < 0.008) continue;
        g.regularPoly(x, y, side * 0.94, 6, 0).stroke({ width: 1, color: THEME.lattice, alpha });
      }
    }
  }

  /** The rendered floor, lit where the wheel stands and falling into darkness at the edges. */
  private drawFloor(width: number, height: number, { wheel, table }: Layout, texture: Texture): void {
    if (!this.floor) {
      this.floor = new Sprite(texture);
      this.floor.anchor.set(0.5);
      this.addChildAt(this.floor, 0);
    }
    // Cover the canvas, with a little bleed so a resize never shows an edge.
    this.floor.scale.set(Math.max(width / texture.width, height / texture.height) * 1.04);
    this.floor.position.set(width / 2, height / 2);

    const g = this.light;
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
    const image = table.image;
    if (image) {
      // the table's shadow on the floor
      g.ellipse(image.x + image.w / 2, image.y + image.h * 0.6, image.w * 0.54, image.h * 0.6).fill(
        radial([
          [0, 'rgba(0,0,0,0.8)'],
          [0.8, 'rgba(0,0,0,0.55)'],
          [1, 'rgba(0,0,0,0)'],
        ]),
      );
    }
  }
}
