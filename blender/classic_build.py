# Crystal Rush, classic set: a wooden roulette wheel, a felt table with a lacquered wooden rail
# (one in perspective for landscape, one top-down for phones) and a dark hex-tile floor.
# Run in Blender 4.2+ (Text Editor > Run Script). Everything lives in the "CrystalRushClassic"
# scene; no other scene is touched. Render with classic_render.py.
#
# Wheel units: 1 Blender unit = 100 design px in src/game/scene/Wheel.ts (radius R = 2.0).
# Table units: the layout grid from src/game/scene/layout.ts, 1 unit = 1 number cell.
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

SCENE = "CrystalRushClassic"
TILT = 0.62
ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
         31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
REDS = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}
LAND_AT = Vector((100, 0, 0))   # where the landscape table is built
PORT_AT = Vector((200, 0, 0))   # where the portrait table is built
FLOOR_Z = -2.6


def lin(hex_color):
    out = []
    for shift in (16, 8, 0):
        c = ((hex_color >> shift) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


# ---------- scene ----------
old = bpy.data.scenes.get(SCENE)
if old:
    for ob in list(old.collection.all_objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for col in list(old.collection.children_recursive):
        bpy.data.collections.remove(col)
    scene = old
else:
    scene = bpy.data.scenes.new(SCENE)


def collection(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col


W_BASE, W_ROTOR, W_TURRET, T_LAND, T_PORT, FLOOR = (collection(n) for n in ("CC_W_BASE", "CC_W_ROTOR", "CC_W_TURRET", "CC_T_LAND", "CC_T_PORT", "CC_FLOOR"))
L_WHEEL, L_RING, L_LAND, L_PORT, L_FLOOR, CAMS = (collection(n) for n in ("CC_L_WHEEL", "CC_L_RING", "CC_L_LAND", "CC_L_PORT", "CC_L_FLOOR", "CC_CAMS"))


# ---------- materials ----------
def fresh(name):
    m = bpy.data.materials.get(name)
    if m:
        bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes.get("Principled BSDF")


def plain(name, color, metallic=0.0, rough=0.4, coat=0.0, emission=None, strength=0.0, transmission=0.0, ior=1.5):
    m, nt, b = fresh(name)
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.04
    b.inputs["Transmission Weight"].default_value = transmission
    b.inputs["IOR"].default_value = ior
    if emission is not None:
        b.inputs["Emission Color"].default_value = lin(emission)
        b.inputs["Emission Strength"].default_value = strength
    return m


def wood(name, dark, light, scale=(1.0, 1.0, 1.0), rings=False, grain=3.0, distortion=7.0, rough=0.28, coat=1.0, burl=False):
    """Procedural lacquered wood: distorted wave bands mapped to two tones, fine noise in the roughness.
    burl=True swaps the bands for soft clouds: no grain direction, so it works on a rail that turns corners."""
    m, nt, b = fresh(name)
    N, L = nt.nodes, nt.links
    tc, mp = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    wave = N.new("ShaderNodeTexWave")
    wave.wave_type = "RINGS" if rings else "BANDS"
    if rings:
        wave.rings_direction = "Z"
    else:
        wave.bands_direction = "Y"
    wave.inputs["Scale"].default_value = grain
    wave.inputs["Distortion"].default_value = distortion
    wave.inputs["Detail"].default_value = 2.0
    wave.inputs["Detail Scale"].default_value = 1.6
    ramp = N.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = lin(dark)
    ramp.color_ramp.elements[1].color = lin(light)
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[1].position = 0.9
    noise = N.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 60.0
    bump = N.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.04
    L.new(tc.outputs["Object"], mp.inputs["Vector"])
    L.new(mp.outputs["Vector"], wave.inputs["Vector"])
    L.new(mp.outputs["Vector"], noise.inputs["Vector"])
    if burl:
        cloud = N.new("ShaderNodeTexNoise")
        cloud.inputs["Scale"].default_value = grain
        cloud.inputs["Detail"].default_value = 3.0
        cloud.inputs["Roughness"].default_value = 0.55
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.38, 0.68
        L.new(mp.outputs["Vector"], cloud.inputs["Vector"])
        L.new(cloud.outputs["Fac"], ramp.inputs["Fac"])
    else:
        L.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    L.new(ramp.outputs["Color"], b.inputs["Base Color"])
    L.new(noise.outputs["Fac"], bump.inputs["Height"])
    L.new(bump.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.04
    return m


def felt(name, color):
    """Baize: fully rough, a little sheen, and a fine noise bump so light catches the weave."""
    m, nt, b = fresh(name)
    N, L = nt.nodes, nt.links
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Sheen Weight"].default_value = 0.35
    noise = N.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 260.0
    noise.inputs["Detail"].default_value = 3.0
    bump = N.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.004
    L.new(noise.outputs["Fac"], bump.inputs["Height"])
    L.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


M = {
    # Lacquered mahogany: the grain is there when you look for it, the reflections do the talking.
    "mahogany": wood("CC_Mahogany", 0x4C1A0B, 0x6A2910, grain=1.6, rough=0.2, burl=True),
    "mahogany_dark": wood("CC_MahoganyDark", 0x30110A, 0x441809, grain=1.6, rough=0.24, burl=True),
    "track": wood("CC_Track", 0xC09462, 0xD6AE7E, rings=True, grain=2.2, distortion=1.6, rough=0.22),
    "maple": wood("CC_Maple", 0xC49A66, 0xD2AC78, rings=True, grain=1.2, distortion=2.4, rough=0.24),
    "inlay": plain("CC_Inlay", 0x5A3418, rough=0.3, coat=1.0),
    "chrome": plain("CC_Chrome", 0xE8E8EC, metallic=1.0, rough=0.07),
    "copper": plain("CC_Copper", 0xE0906A, metallic=1.0, rough=0.13),
    "red": plain("CC_Red", 0xC8101C, rough=0.28, coat=0.8),
    "black": plain("CC_Black", 0x0A0A0C, rough=0.28, coat=0.8),
    "green": plain("CC_Green", 0x0E8A3A, rough=0.28, coat=0.8),
    "red_floor": plain("CC_RedFloor", 0x8E0C14, rough=0.4, coat=0.4),
    "black_floor": plain("CC_BlackFloor", 0x060607, rough=0.4, coat=0.4),
    "green_floor": plain("CC_GreenFloor", 0x0A6A2C, rough=0.4, coat=0.4),
    "white": plain("CC_White", 0xF6F5F0, rough=0.5),
    "gem": plain("CC_Gem", 0x9AF5EA, rough=0.02, transmission=1.0, ior=1.75, emission=0x8AF5E8, strength=1.2),
    "felt": felt("CC_Felt", 0x176B2C),
    "print": plain("CC_Print", 0xF4F3EC, rough=0.85),
    "print_red": plain("CC_PrintRed", 0xB80C14, rough=0.6),
    "print_black": plain("CC_PrintBlack", 0x040405, rough=0.6),
    "print_green": plain("CC_PrintGreen", 0x0F7A36, rough=0.85),
    "tile": plain("CC_Tile", 0x121214, rough=0.38),
    "grout": plain("CC_Grout", 0x55555E, rough=0.6),
}


def system_font(*names):
    """First font that exists on this machine; None falls back to Blender's built-in face."""
    for n in names:
        for folder in ("/System/Library/Fonts/Supplemental", "/Library/Fonts", "/System/Library/Fonts", "C:/Windows/Fonts"):
            p = os.path.join(folder, n)
            if os.path.exists(p):
                try:
                    return bpy.data.fonts.load(p, check_existing=True)
                except Exception:
                    pass
    return None


FONT_WHEEL = system_font("Arial Bold.ttf", "arialbd.ttf")
FONT_TABLE = system_font("Trebuchet MS Bold Italic.ttf", "trebucbi.ttf", "Arial Bold Italic.ttf", "arialbi.ttf")
FONT_LABEL = system_font("Trebuchet MS Bold.ttf", "trebucbd.ttf", "Arial Bold.ttf", "arialbd.ttf")


# ---------- mesh helpers ----------
def finish(name, bm, col, mats, smooth=True, sharp_deg=38, at=(0, 0, 0)):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        try:
            me.set_sharp_from_angle(angle=math.radians(sharp_deg))
        except Exception:
            pass
    ob = bpy.data.objects.new(name, me)
    ob.location = at
    col.objects.link(ob)
    return ob


def lathe(name, profile, col, mats, mat_of=None, steps=192, closed=False, **kw):
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / steps), r * math.sin(2 * math.pi * i / steps), z))
                          for i in range(steps)])
    n = len(profile)
    for j in range(n if closed else n - 1):
        a, b = rings[j], rings[(j + 1) % n]
        for i in range(steps):
            k = (i + 1) % steps
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                f = bm.faces.new((a[0], b[i], b[k]))
            elif len(b) == 1:
                f = bm.faces.new((a[i], b[0], a[k]))
            else:
                f = bm.faces.new((a[i], b[i], b[k], a[k]))
            f.material_index = mat_of(j) if mat_of else 0
    return finish(name, bm, col, mats, **kw)


def bead(name, r, z, radius, col, mat, steps=192):
    prof = [(r + radius * math.cos(2 * math.pi * k / 12), z + radius * math.sin(2 * math.pi * k / 12)) for k in range(12)]
    return lathe(name, prof, col, [mat], steps=steps, closed=True)


def box(bm, cx, cy, cz, sx, sy, sz, rot_z=0.0, mat=0):
    geo = bmesh.ops.create_cube(bm, size=1.0)
    verts = geo["verts"]
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=verts)
    bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=verts)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot_z, 3, "Z"), verts=verts)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat


def text(col, body, loc, size, mat, font=None, rot=0.0, shear=0.0, name=None):
    cu = bpy.data.curves.new(name or f"CC_Txt_{body}", "FONT")
    cu.body = body
    cu.size = size
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.shear = shear
    if font:
        cu.font = font
    cu.materials.append(mat)
    ob = bpy.data.objects.new(cu.name, cu)
    ob.location = loc
    ob.rotation_euler = (0, 0, rot)
    col.objects.link(ob)
    return ob


# =====================================================================================
# WHEEL
# =====================================================================================
RIM_Z = 0.21
# Cross-section, inside to outside: rotor well, concave ball track, lip, broad sloping rim, wall.
body = [
    (0.0, -0.13), (1.615, -0.13), (1.63, 0.0), (1.66, 0.006), (1.72, 0.03), (1.78, 0.066), (1.83, 0.108), (1.865, 0.15),  # track
    (1.875, 0.165), (1.885, 0.175),                                                                                    # lip
    (1.93, 0.195), (1.99, RIM_Z), (2.05, RIM_Z - 0.004), (2.085, RIM_Z - 0.03), (2.10, RIM_Z - 0.075),                  # rim
    (2.10, -0.26), (2.085, -0.30), (2.07, -0.33), (0.0, -0.33),                                                         # wall
]
lathe("CC_Body", body, W_BASE, [M["mahogany"], M["track"], M["mahogany_dark"]],
      mat_of=lambda j: 1 if j < 7 else (2 if j >= 15 else 0))
bead("CC_TrimLip", 1.882, 0.176, 0.009, W_BASE, M["chrome"])
bead("CC_TrimTrack", 1.632, 0.004, 0.007, W_BASE, M["chrome"])
lathe("CC_TrimBand", [(2.103, -0.14), (2.109, -0.15), (2.109, -0.19), (2.103, -0.20)], W_BASE, [M["chrome"]])

bm = bmesh.new()
for i in range(8):
    a = 2 * math.pi * (i + 0.5) / 8
    along = i % 2 == 0  # canoe deflectors, alternately radial and tangential
    geo = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=1.0)
    vs = geo["verts"]
    bmesh.ops.scale(bm, vec=(0.105 if along else 0.036, 0.036 if along else 0.105, 0.024), verts=vs)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-32), 3, "Y"), verts=vs)
    bmesh.ops.translate(bm, vec=(1.765, 0, 0.068), verts=vs)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Z"), verts=vs)
finish("CC_Deflectors", bm, W_BASE, [M["chrome"]])

STEP = 2 * math.pi / 37
SUB = 6
NUM_IN, NUM_OUT, POCKET_IN = 1.28, 1.54, 1.0
PZ = -0.07  # pocket floor
color_of = lambda n: "green" if n == 0 else ("red" if n in REDS else "black")
slots = ["red", "black", "green", "red_floor", "black_floor", "green_floor"]

bm = bmesh.new()


def arc_quad(r0, r1, a0, a1, z0, z1, mat):
    for s in range(SUB):
        t0 = a0 + (a1 - a0) * s / SUB
        t1 = a0 + (a1 - a0) * (s + 1) / SUB
        vs = [bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for (r, t, z) in
              ((r0, t0, z0), (r1, t0, z1), (r1, t1, z1), (r0, t1, z0))]
        f = bm.faces.new(vs)
        f.material_index = mat


# Screen angle in Pixi runs clockwise from the top (y down); Blender's top view is y up, so mirror.
for i, n in enumerate(ORDER):
    mid = math.pi / 2 - i * STEP
    a0, a1 = mid + STEP / 2, mid - STEP / 2
    c = color_of(n)
    arc_quad(NUM_IN, NUM_OUT, a0, a1, 0.012, 0.0, slots.index(c))             # number band, sloping out a touch
    arc_quad(POCKET_IN, NUM_IN, a0, a1, PZ + 0.02, PZ, slots.index(c + "_floor"))  # pocket floor
    arc_quad(NUM_IN, NUM_IN, a0, a1, PZ, 0.012, slots.index(c))                # back wall of the pocket
    text(W_ROTOR, str(n), (1.413 * math.cos(mid), 1.413 * math.sin(mid), 0.012), 0.19 if n > 9 else 0.21, M["white"],
         font=FONT_WHEEL, rot=mid - math.pi / 2, name=f"CC_WNum_{n}")
finish("CC_Ring", bm, W_ROTOR, [M[s] for s in slots], smooth=False)

bm = bmesh.new()
for i in range(37):
    a = math.pi / 2 - (i - 0.5) * STEP
    box(bm, (POCKET_IN + NUM_IN) / 2 + 0.005, 0, (PZ + 0.03) / 2, NUM_IN - POCKET_IN + 0.01, 0.013, 0.03 - PZ, rot_z=a)  # fret
    box(bm, (NUM_IN + NUM_OUT) / 2, 0, 0.007, NUM_OUT - NUM_IN, 0.008, 0.008, rot_z=a)                                # band line
finish("CC_Frets", bm, W_ROTOR, [M["chrome"]], smooth=False)

bead("CC_RingOuter", NUM_OUT + 0.006, 0.002, 0.013, W_ROTOR, M["chrome"])
bead("CC_RingMid", NUM_IN, 0.016, 0.009, W_ROTOR, M["chrome"])
bead("CC_RingInner", POCKET_IN - 0.004, PZ + 0.085, 0.016, W_ROTOR, M["chrome"])
lathe("CC_Skirt", [(NUM_OUT + 0.015, 0.0), (1.60, -0.02), (1.60, -0.05)], W_ROTOR, [M["black"]])
CONE_TOP = 0.26
lathe("CC_Cone", [(POCKET_IN, PZ), (POCKET_IN - 0.01, PZ + 0.075), (0.93, 0.03), (0.7, 0.10), (0.45, 0.18), (0.3, 0.225), (0.0, CONE_TOP)],
      W_ROTOR, [M["maple"]])
bm = bmesh.new()
for i in range(8):  # veneer joints: eight dark inlay lines down the cone
    a = i * math.pi / 4 + math.pi / 8
    for (r0, z0), (r1, z1) in (((0.93, 0.03), (0.7, 0.10)), ((0.7, 0.10), (0.45, 0.18)), ((0.45, 0.18), (0.3, 0.225))):
        geo = bmesh.ops.create_cube(bm, size=1.0)
        vs = geo["verts"]
        length = math.hypot(r1 - r0, z1 - z0)
        bmesh.ops.scale(bm, vec=(length, 0.012, 0.004), verts=vs)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.atan2(z1 - z0, r1 - r0) + math.pi, 3, "Y"), verts=vs)
        bmesh.ops.translate(bm, vec=((r0 + r1) / 2, 0, (z0 + z1) / 2 + 0.002), verts=vs)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Z"), verts=vs)
finish("CC_ConeInlay", bm, W_ROTOR, [M["inlay"]], smooth=False)

# Turret: turned copper, the classic stack of bulbs, with a small crystal finial on top.
T0 = CONE_TOP - 0.02
turret = [(0.0, 0.0), (0.36, 0.0), (0.37, 0.02), (0.34, 0.05), (0.24, 0.08), (0.15, 0.10), (0.115, 0.13), (0.11, 0.18),
          (0.14, 0.21), (0.22, 0.24), (0.245, 0.27), (0.22, 0.30), (0.13, 0.33), (0.10, 0.36), (0.10, 0.40),
          (0.13, 0.43), (0.19, 0.46), (0.205, 0.49), (0.185, 0.52), (0.12, 0.55), (0.085, 0.58), (0.085, 0.62),
          (0.11, 0.645), (0.15, 0.67), (0.16, 0.70), (0.14, 0.73), (0.09, 0.755), (0.06, 0.77), (0.0, 0.775)]
TS = 1.25  # the reference turret is tall
lathe("CC_Column", [(r * 1.15, T0 + z * TS) for (r, z) in turret], W_TURRET, [M["copper"]], steps=128, sharp_deg=60)
bm = bmesh.new()
z0 = T0 + 0.765 * TS
gb, gg, gt = z0, z0 + 0.09, z0 + 0.25
tip, base_pt = bm.verts.new((0, 0, gt)), bm.verts.new((0, 0, gb))
hexagon = [bm.verts.new((0.085 * math.cos(math.pi / 6 + k * math.pi / 3), 0.085 * math.sin(math.pi / 6 + k * math.pi / 3), gg)) for k in range(6)]
for k in range(6):
    bm.faces.new((tip, hexagon[k], hexagon[(k + 1) % 6]))
    bm.faces.new((base_pt, hexagon[(k + 1) % 6], hexagon[k]))
finish("CC_Gem", bm, W_TURRET, [M["gem"]], smooth=False)
GEM_Z = (gb + gt) / 2

# =====================================================================================
# TABLES
# =====================================================================================
def rrect(x0, y0, x1, y1, r, n=14):
    pts = []
    for (cx, cy, a0) in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def build_table(col, at, w, h, cells, hlines, vlines, labels, num_size, pad=0.62, rail_r=0.4):
    """A felt table of w x h layout units with a round wooden rail. Layout y runs away from the
    player in layout.ts (0 = far), so world Y = h - ty. Returns {key: (tx, ty, tw, th)}."""
    P = lambda tx, ty, z=0.0: Vector((at.x + tx, at.y + (h - ty), z))
    x0, y0, x1, y1 = at.x - pad, at.y - pad, at.x + w + pad, at.y + h + pad

    def slab(name, pts, z_top, z_bot, mat):
        bm = bmesh.new()
        top = [bm.verts.new((x, y, z_top)) for (x, y) in pts]
        bot = [bm.verts.new((x, y, z_bot)) for (x, y) in pts]
        bm.faces.new(top)
        bm.faces.new(list(reversed(bot)))
        for i in range(len(pts)):
            k = (i + 1) % len(pts)
            bm.faces.new((top[i], bot[i], bot[k], top[k]))
        return finish(name, bm, col, [mat], smooth=True, sharp_deg=50)

    slab(f"{col.name}_Felt", rrect(x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, 0.9), 0.0, -0.1, M["felt"])
    slab(f"{col.name}_Apron", rrect(x0 - 0.42, y0 - 0.42, x1 + 0.42, y1 + 0.42, 1.25), -0.02, -1.5, M["mahogany_dark"])

    rail = bpy.data.curves.new(f"{col.name}_Rail", "CURVE")
    rail.dimensions = "3D"
    path = rrect(x0 - 0.12, y0 - 0.12, x1 + 0.12, y1 + 0.12, 1.0, n=24)
    sp = rail.splines.new("POLY")
    sp.points.add(len(path) - 1)
    for i, (x, y) in enumerate(path):
        sp.points[i].co = (x, y, 0.10, 1.0)
    sp.use_cyclic_u = True
    rail.bevel_depth = rail_r
    rail.bevel_resolution = 12
    rail.materials.append(M["mahogany"])
    col.objects.link(bpy.data.objects.new(rail.name, rail))

    # printed layout: lines, ovals, numbers and labels, a hair above the cloth
    bm = bmesh.new()
    LW = 0.034

    def quad(a, b, c, d, mat=0):
        f = bm.faces.new([bm.verts.new(v) for v in (a, b, c, d)])
        f.material_index = mat

    for (ty, tx0, tx1) in hlines:
        quad(P(tx0 - LW / 2, ty - LW / 2, 0.0020), P(tx1 + LW / 2, ty - LW / 2, 0.0020), P(tx1 + LW / 2, ty + LW / 2, 0.0020), P(tx0 - LW / 2, ty + LW / 2, 0.0020))
    for (tx, ty0, ty1) in vlines:
        quad(P(tx - LW / 2, ty0, 0.0026), P(tx + LW / 2, ty0, 0.0026), P(tx + LW / 2, ty1, 0.0026), P(tx - LW / 2, ty1, 0.0026))

    def ellipse(tx, ty, rx, ry, mat, z=0.0032, seg=56):
        c = P(tx, ty, z)
        f = bm.faces.new([bm.verts.new((c.x + rx * math.cos(2 * math.pi * k / seg), c.y + ry * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
        f.material_index = mat

    def diamond(tx, ty, rx, ry, mat, z=0.0032):
        c = P(tx, ty, z)
        f = bm.faces.new([bm.verts.new(v) for v in ((c.x - rx, c.y, z), (c.x, c.y - ry, z), (c.x + rx, c.y, z), (c.x, c.y + ry, z))])
        f.material_index = mat

    for key, (tx, ty, tw, th) in cells.items():
        cx, cy = tx + tw / 2, ty + th / 2
        if key.startswith("n:"):
            n = int(key[2:])
            if n == 0:
                ellipse(cx, cy, min(tw * 0.36, th * 2.4), min(th * 0.36, tw * 2.4), 3)
            else:
                ellipse(cx, cy, min(tw * 0.40, th * 0.72), th * 0.36, 1 if n in REDS else 2)
            text(col, str(n), P(cx, cy, 0.0045), num_size, M["print"], font=FONT_TABLE, name=f"{col.name}_n{n}")
        elif key in ("red", "black"):
            long, short = max(tw, th), min(tw, th)
            rx, ry = (long * 0.30, short * 0.30) if tw >= th else (short * 0.30, long * 0.30)
            diamond(cx, cy, rx, ry, 1 if key == "red" else 2)
        else:
            body, size, rot = labels[key]
            text(col, body, P(cx, cy, 0.0045), size, M["print"], font=FONT_TABLE, rot=rot, name=f"{col.name}_{key}")
    finish(f"{col.name}_Print", bm, col, [M["print"], M["print_red"], M["print_black"], M["print_green"]], smooth=False)
    return cells


# ---- landscape: 14 x 4.24 units, the grid from layout.ts ----
LW_, LH_ = 14.0, 4.24
land = {"n:0": (0, 0, 1, 3)}
for n in range(1, 37):
    land[f"n:{n}"] = (1 + (math.ceil(n / 3) - 1), 2 - ((n - 1) % 3), 1, 1)
for i, k in enumerate(("c3", "c2", "c1")):
    land[k] = (13, i, 1, 1)
for i, k in enumerate(("d1", "d2", "d3")):
    land[k] = (1 + 4 * i, 3, 4, 0.62)
for i, k in enumerate(("low", "even", "red", "black", "odd", "high")):
    land[k] = (1 + 2 * i, 3.62, 2, 0.62)
land_h = [(0, 0, 14), (1, 1, 14), (2, 1, 14), (3, 0, 14), (3.62, 1, 13), (4.24, 1, 13)]
land_v = [(0, 0, 3), (1, 0, 4.24), (13, 0, 4.24), (14, 0, 3)] + [(x, 0, 3) for x in range(2, 13)] \
    + [(x, 3, 3.62) for x in (5, 9)] + [(x, 3.62, 4.24) for x in (3, 5, 7, 9, 11)]
up = math.pi / 2
land_labels = {
    "d1": ("1st 12", 0.44, 0), "d2": ("2nd 12", 0.44, 0), "d3": ("3rd 12", 0.44, 0),
    "low": ("1 to 18", 0.42, 0), "even": ("Even", 0.42, 0), "odd": ("Odd", 0.42, 0), "high": ("19 to 36", 0.42, 0),
    "c1": ("2 to 1", 0.3, up), "c2": ("2 to 1", 0.3, up), "c3": ("2 to 1", 0.3, up),
}
build_table(T_LAND, LAND_AT, LW_, LH_, land, land_h, land_v, land_labels, num_size=0.52)

# ---- portrait: wide cells so the table fills a phone without stretching the print ----
OW, CW = 1.7, 2.4               # outside/dozen column width, number cell width (cells are 1 tall)
NX = OW * 2                     # where the number grid starts
PW_, PH_ = NX + CW * 3, 14.0
port = {"n:0": (NX, 0, CW * 3, 1)}
for n in range(1, 37):
    port[f"n:{n}"] = (NX + CW * ((n - 1) % 3), math.ceil(n / 3), CW, 1)
for i, k in enumerate(("c1", "c2", "c3")):
    port[k] = (NX + CW * i, 13, CW, 1)
for i, k in enumerate(("d1", "d2", "d3")):
    port[k] = (OW, 1 + 4 * i, OW, 4)
for i, k in enumerate(("low", "even", "red", "black", "odd", "high")):
    port[k] = (0, 1 + 2 * i, OW, 2)
port_h = [(0, NX, PW_), (14, NX, PW_)] + [(y, 0, PW_) for y in (1, 5, 9, 13)] \
    + [(y, NX, PW_) for y in (2, 3, 4, 6, 7, 8, 10, 11, 12)] + [(y, 0, OW) for y in (3, 7, 11)]
port_v = [(0, 1, 13), (OW, 1, 13), (NX, 0, 14), (NX + CW, 1, 14), (NX + CW * 2, 1, 14), (PW_, 0, 14)]
port_labels = {
    "d1": ("1st 12", 0.62, up), "d2": ("2nd 12", 0.62, up), "d3": ("3rd 12", 0.62, up),
    "low": ("1 to 18", 0.46, up), "even": ("Even", 0.5, up), "odd": ("Odd", 0.5, up), "high": ("19 to 36", 0.46, up),
    "c1": ("2 to 1", 0.44, 0), "c2": ("2 to 1", 0.44, 0), "c3": ("2 to 1", 0.44, 0),
}
PORT_PAD, PORT_RAIL = 0.35, 0.28
build_table(T_PORT, PORT_AT, PW_, PH_, port, port_h, port_v, port_labels, num_size=0.58, pad=PORT_PAD, rail_r=PORT_RAIL)

# =====================================================================================
# FLOOR: dark hex tiles with brighter joints, under the landscape table
# =====================================================================================
bm = bmesh.new()
HR = 0.34
dx, dy = math.sqrt(3) * HR, 1.5 * HR
fc = LAND_AT + Vector((LW_ / 2, 8, 0))
for j in range(-70, 150):
    for i in range(-110, 111):
        cx, cy = fc.x + i * dx + (dx / 2 if j % 2 else 0), fc.y + j * dy
        bm.faces.new([bm.verts.new((cx + HR * 0.86 * math.cos(math.pi / 6 + k * math.pi / 3), cy + HR * 0.86 * math.sin(math.pi / 6 + k * math.pi / 3), FLOOR_Z)) for k in range(6)])
finish("CC_Tiles", bm, FLOOR, [M["tile"]], smooth=False)
bm = bmesh.new()
bm.faces.new([bm.verts.new((fc.x + sx * 90, fc.y + sy * 90, FLOOR_Z - 0.012)) for (sx, sy) in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
finish("CC_Joints", bm, FLOOR, [M["grout"]], smooth=False)


# =====================================================================================
# CAMERAS AND LIGHTS
# =====================================================================================
def look_at(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def camera(name, loc, target, ortho=None, lens=28.0):
    cam = bpy.data.cameras.new(name)
    if ortho:
        cam.type = "ORTHO"
        cam.ortho_scale = ortho
    else:
        cam.lens = lens
        cam.sensor_width = 36
    cam.clip_end = 400
    ob = bpy.data.objects.new(name, cam)
    CAMS.objects.link(ob)
    ob.location = loc
    look_at(ob, target)
    return ob


def area(col, name, loc, size, power, color, target, disk=False):
    li = bpy.data.lights.new(name, "AREA")
    li.shape = "DISK" if disk else "RECTANGLE"
    li.size = size[0]
    if not disk:
        li.size_y = size[1]
    li.energy = power
    li.color = color
    ob = bpy.data.objects.new(name, li)
    col.objects.link(ob)
    ob.location = loc
    look_at(ob, target)
    return ob


elev = math.asin(TILT)
D = 14
camera("CC_CamTilt", (0, -D * math.cos(elev), D * math.sin(elev)), (0, 0, 0), ortho=4.6)
camera("CC_CamTop", (0, -0.0001, D), (0, 0, 0), ortho=3.3)
tc = LAND_AT + Vector((LW_ / 2, 0, 0))
LAND_ELEV, LAND_DIST = math.radians(50), 40.0  # the reference looks down at about 50 degrees through a long lens
camera("CC_CamLand", tc + Vector((0, 2.0 - LAND_DIST * math.cos(LAND_ELEV), LAND_DIST * math.sin(LAND_ELEV))), tc + Vector((0, 2.0, 0)), lens=78.0)
pc = PORT_AT + Vector((PW_ / 2, PH_ / 2, 0))
camera("CC_CamFloor", tc + Vector((0, -10, 12)), tc + Vector((0, 4.5, FLOOR_Z)), lens=24.0)  # wide, so the tiles shrink into the distance
camera("CC_CamPort", pc + Vector((0, -0.0001, 30)), pc, ortho=PH_ + 2.0)  # 16 units tall; render at 1280 x 1624

warm, cool = (1.0, 0.93, 0.84), (0.86, 0.92, 1.0)
area(L_WHEEL, "CC_WKey", (-4.5, -3.5, 5.5), (5, 3), 560, warm, (0, 0, 0))
area(L_WHEEL, "CC_WRim", (4.5, 4.0, 3.2), (5, 2), 420, cool, (0, 0, 0))
area(L_WHEEL, "CC_WFill", (3.0, -5.0, 2.0), (4, 2), 110, warm, (0, 0, 0))
area(L_WHEEL, "CC_WTop", (0, 0, 7.0), (7, 7), 150, (1, 1, 1), (0, 0, 0))
for i in range(6):  # rotor pass: even from every side, nothing straight above the lens
    a = i * math.pi / 3
    area(L_RING, f"CC_Ring{i}", (5.5 * math.cos(a), 5.5 * math.sin(a), 3.2), (2.5,), 210, (1, 0.97, 0.94), (0, 0, 0), disk=True)

lc = LAND_AT + Vector((LW_ / 2, LH_ / 2, 0))
area(L_LAND, "CC_LPool", lc + Vector((0, 0.9, 10)), (7, 4), 1500, warm, lc)                    # pool of light on the cloth
area(L_LAND, "CC_LFront", lc + Vector((0, -9, 6)), (16, 2.5), 900, (1, 1, 1), lc + Vector((0, -2, 0)))  # long highlight on the near rail
area(L_LAND, "CC_LBack", lc + Vector((0, 10, 4)), (16, 2), 500, cool, lc + Vector((0, 3, 0)))
area(L_PORT, "CC_PPool", pc + Vector((0, 0, 11)), (8, 10), 2400, warm, pc)
area(L_PORT, "CC_PSide", pc + Vector((-10, 0, 5)), (2, 16), 600, (1, 1, 1), pc)
area(L_PORT, "CC_PSide2", pc + Vector((10, 3, 5)), (2, 16), 350, cool, pc)
# Floor lights are hidden from glossy rays, or the tiles would mirror the lamps themselves.
area(L_FLOOR, "CC_FSpot", tc + Vector((0, 6, 14)), (16,), 9000, (1.0, 0.97, 0.92), tc + Vector((0, 6, FLOOR_Z)), disk=True).visible_glossy = False
area(L_FLOOR, "CC_FWash", tc + Vector((0, 45, 30)), (80, 30), 30000, cool, tc + Vector((0, 40, FLOOR_Z))).visible_glossy = False

world = bpy.data.worlds.get("CC_World") or bpy.data.worlds.new("CC_World")
world.use_nodes = True
wn = world.node_tree
for node in list(wn.nodes):
    if node.type not in ("BACKGROUND", "OUTPUT_WORLD"):
        wn.nodes.remove(node)
bg = wn.nodes.get("Background")
w_tc, w_wave, w_ramp = wn.nodes.new("ShaderNodeTexCoord"), wn.nodes.new("ShaderNodeTexWave"), wn.nodes.new("ShaderNodeValToRGB")
w_wave.wave_type, w_wave.bands_direction = "BANDS", "Z"  # horizontal strips: something for metal and lacquer to reflect
w_wave.inputs["Scale"].default_value = 1.3
w_wave.inputs["Distortion"].default_value = 0.6
w_ramp.color_ramp.elements[0].position, w_ramp.color_ramp.elements[0].color = 0.55, lin(0x101014)
w_ramp.color_ramp.elements[1].position, w_ramp.color_ramp.elements[1].color = 0.8, (1, 0.98, 0.95, 1)
wn.links.new(w_tc.outputs["Generated"], w_wave.inputs["Vector"])
wn.links.new(w_wave.outputs["Fac"], w_ramp.inputs["Fac"])
wn.links.new(w_ramp.outputs["Color"], bg.inputs["Color"])
bg.inputs["Strength"].default_value = 0.45
scene.world = world

# ---------- render settings ----------
scene.render.engine = "CYCLES"
scene.cycles.samples = 256
scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as err:
    print("GPU not set:", err)
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
try:
    scene.view_settings.look = "None"
except Exception:
    pass
scene.render.resolution_x, scene.render.resolution_y = 1152, 832
scene.render.resolution_percentage = 100
scene.camera = bpy.data.objects["CC_CamTilt"]
scene["cc_gem_z"] = GEM_Z
scene["cc_layout"] = repr({"land": {"w": LW_, "h": LH_, "cells": land}, "port": {"w": PW_, "h": PH_, "cells": port}})
bpy.context.window.scene = scene
print("built", {c.name: len(c.objects) for c in (W_BASE, W_ROTOR, W_TURRET, T_LAND, T_PORT, FLOOR)}, "fonts", [f.name if f else None for f in (FONT_WHEEL, FONT_TABLE, FONT_LABEL)])
