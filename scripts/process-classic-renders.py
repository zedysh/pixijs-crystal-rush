#!/usr/bin/env python3
"""Turn the Blender passes (blender/classic_render.py) into game assets.

    python3 scripts/process-classic-renders.py ~/Projects/crystal-rush-renders/classic

Crops each pass to its alpha, writes WebP at full and half size into src/assets/classic, and
writes layout.json: the framing of the wheel sprites and, for both tables, every bet spot's
corners as a fraction of the cropped image. The game builds its hit areas from that file, so
they sit on the printed cloth exactly.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageEnhance

SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'classic')
os.makedirs(OUT, exist_ok=True)
L = json.load(open(os.path.join(SRC, 'layout.json')))
TILT = 0.62
meta = {}


def even_bbox(im, pad=2):
    x0, y0, x1, y1 = im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox()
    x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)
    x0 -= x0 % 2; y0 -= y0 % 2; x1 += x1 % 2; y1 += y1 % 2
    return x0, y0, min(x1, im.width), min(y1, im.height)


def save(im, name, q):
    im.save(f'{OUT}/{name}.webp', quality=q, method=6)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{OUT}/{name}-sm.webp', quality=q, method=6)
    return [os.path.getsize(f'{OUT}/{name}{s}.webp') // 1024 for s in ('', '-sm')]


# ---- wheel: base and turret share the tilted orthographic camera (4.6 units wide), rotor is top-down (3.3) ----
wheel = {}
for name, ortho in (('base', 4.6), ('turret', 4.6), ('rotor', 3.3)):
    im = Image.open(f'{SRC}/wheel_{name}.png').convert('RGBA')
    box = (0, 0, im.width, im.height) if name == 'rotor' else even_bbox(im)
    c = im.crop(box)
    if name == 'rotor':
        # lit evenly from every side for the top-down pass, so it needs its contrast back
        alpha = c.getchannel('A')
        c = ImageEnhance.Contrast(ImageEnhance.Brightness(c.convert('RGB')).enhance(0.93)).enhance(1.14).convert('RGBA')
        c.putalpha(alpha)
    wheel[name] = {
        'w': c.width, 'h': c.height,
        'ax': round((im.width / 2 - box[0]) / c.width, 6), 'ay': round((im.height / 2 - box[1]) / c.height, 6),
        'pxPerUnit': round(im.width / ortho, 4),
    }
    print(name, c.size, 'KB', save(c, name, 82))
wheel['gemY'] = round(-L['gemZ'] * math.cos(math.asin(TILT)) * 100, 2)  # design px above the axis
meta['wheel'] = wheel


# ---- tables ----
def homography(src, dst):
    rows = []
    for (x, y), (u, v) in zip(src, dst):
        rows += [[x, y, 1, 0, 0, 0, -u * x, -u * y, -u], [0, 0, 0, x, y, 1, -v * x, -v * y, -v]]
    return np.linalg.svd(np.array(rows))[2][-1].reshape(3, 3)


def project(h, x, y):
    p = h @ np.array([x, y, 1.0])
    return p[0] / p[2], p[1] / p[2]


def land_cells():
    c = {'n:0': (0, 0, 1, 3)}
    for n in range(1, 37): c[f'n:{n}'] = (1 + (math.ceil(n / 3) - 1), 2 - ((n - 1) % 3), 1, 1)
    for i, k in enumerate(('c3', 'c2', 'c1')): c[k] = (13, i, 1, 1)
    for i, k in enumerate(('d1', 'd2', 'd3')): c[k] = (1 + 4 * i, 3, 4, 0.62)
    for i, k in enumerate(('low', 'even', 'red', 'black', 'odd', 'high')): c[k] = (1 + 2 * i, 3.62, 2, 0.62)
    return c


def port_cells(ow=1.7, cw=2.4):
    nx = ow * 2
    c = {'n:0': (nx, 0, cw * 3, 1)}
    for n in range(1, 37): c[f'n:{n}'] = (nx + cw * ((n - 1) % 3), math.ceil(n / 3), cw, 1)
    for i, k in enumerate(('c1', 'c2', 'c3')): c[k] = (nx + cw * i, 13, cw, 1)
    for i, k in enumerate(('d1', 'd2', 'd3')): c[k] = (ow, 1 + 4 * i, ow, 4)
    for i, k in enumerate(('low', 'even', 'red', 'black', 'odd', 'high')): c[k] = (0, 1 + 2 * i, ow, 2)
    return c


# key, cells, table size in units, how far the rail reaches past the grid, (brightness, contrast)
TABLES = (
    ('land', land_cells(), (14, 4.24), 0.62 + 0.12 + 0.4, None),
    ('port', port_cells(), (1.7 * 2 + 2.4 * 3, 14), 0.35 + 0.12 + 0.28, (0.9, 1.14)),
)
for key, cells, (tw_units, th_units), rail, grade in TABLES:
    im = Image.open(f'{SRC}/table_{key}.png').convert('RGBA')
    W, H = im.size
    assert [W, H] == L[key]['frame'], 'layout.json was exported for another frame size'
    box = even_bbox(im)
    c = im.crop(box)
    if grade:
        alpha = c.getchannel('A')
        c = ImageEnhance.Contrast(ImageEnhance.Brightness(c.convert('RGB')).enhance(grade[0])).enhance(grade[1]).convert('RGBA')
        c.putalpha(alpha)
    norm = lambda p: [round((p[0] * W - box[0]) / c.width, 5), round((p[1] * H - box[1]) / c.height, 5)]
    spots, src, dst = {}, [], []
    for k, v in L[key]['spots'].items():
        q = [norm(p) for p in v['quad']]
        spots[k] = {'q': [x for p in q for x in p], 'c': norm(v['c'])}
        tx, ty, tw, th = cells[k]
        src += [(tx, ty), (tx + tw, ty), (tx + tw, ty + th), (tx, ty + th)]
        dst += q
    # The cloth is a plane, so one homography maps table units to the image; use it for the rails.
    h = homography(src, dst)
    far, near = project(h, tw_units / 2, -rail)[1], project(h, tw_units / 2, th_units + rail)[1]
    meta[key] = {'w': c.width, 'h': c.height, 'far': round(far, 4), 'near': round(near, 4), 'spots': spots}
    print(key, c.size, 'rails', round(far, 3), round(near, 3), 'KB', save(c, f'table-{key}', 84))

# ---- floor: a backdrop under a vignette, so modest sizes are enough ----
floor = ImageEnhance.Brightness(Image.open(f'{SRC}/floor.png').convert('RGB').resize((1440, 900), Image.LANCZOS)).enhance(1.5)
floor.save(f'{OUT}/floor.webp', quality=50, method=6)
floor.resize((800, 500), Image.LANCZOS).save(f'{OUT}/floor-sm.webp', quality=42, method=6)  # phones and Lite mode
print('floor KB', os.path.getsize(f'{OUT}/floor.webp') // 1024)

json.dump(meta, open(f'{OUT}/layout.json', 'w'), separators=(',', ':'))
print('wheel', json.dumps(wheel))
