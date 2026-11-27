# Crystal Rush: roulette wheel for pre-rendered sprites.
# Run in Blender 4.2+ (Text Editor > Run Script). Builds a "CrystalRush" scene with three
# collections (CR_BASE, CR_ROTOR, CR_TURRET), lights and two orthographic cameras.
# Nothing outside that scene is touched. Render with wheel_render.py.
#
# Units: 1 Blender unit = 100 design px in src/game/scene/Wheel.ts (wheel radius R = 2.0).
import bpy, bmesh, math
from mathutils import Vector, Matrix

SCENE = "CrystalRush"
TILT = 0.62  # must match WHEEL_TILT in layout.ts: sin(camera elevation)
ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
         31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
REDS = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}


def lin(hex_color):
    """sRGB hex -> linear RGBA."""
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


BASE, ROTOR, TURRET, RIG = (collection(n) for n in ("CR_BASE", "CR_ROTOR", "CR_TURRET", "CR_RIG"))


# ---------- materials ----------
def material(name, color, metallic=0.0, rough=0.4, coat=0.0, emission=None, strength=0.0, transmission=0.0, ior=1.5):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.05
    b.inputs["Transmission Weight"].default_value = transmission
    b.inputs["IOR"].default_value = ior
    if emission is not None:
        b.inputs["Emission Color"].default_value = lin(emission)
        b.inputs["Emission Strength"].default_value = strength
    return m


M = {
    "lacquer": material("CR_Lacquer", 0x3B1F78, rough=0.22, coat=1.0),
    "bowl": material("CR_Bowl", 0x2A1658, rough=0.3, coat=0.6),
    "gold": material("CR_Gold", 0xF2C879, metallic=1.0, rough=0.22),
    "red": material("CR_Red", 0xE0315F, rough=0.32, coat=0.5),
    "black": material("CR_Black", 0x140E22, rough=0.3, coat=0.5),
    "green": material("CR_Green", 0x1FA883, rough=0.32, coat=0.5),
    "red_floor": material("CR_RedFloor", 0x7C1630, rough=0.5),
    "black_floor": material("CR_BlackFloor", 0x0B0714, rough=0.5),
    "green_floor": material("CR_GreenFloor", 0x0F5A46, rough=0.5),
    "cone": material("CR_Cone", 0x6A48B8, metallic=0.75, rough=0.3),
    "gem": material("CR_Gem", 0x8AF5E8, rough=0.03, transmission=1.0, ior=1.7, emission=0x8AF5E8, strength=0.6),
}


# ---------- mesh helpers ----------
def finish(name, bm, col, mats, smooth=True, sharp_deg=38):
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
    col.objects.link(ob)
    return ob


def lathe(name, profile, col, mats, mat_of=None, steps=160, closed=False, **kw):
    """Revolve a list of (r, z) points around Z. mat_of(segment index) picks the material slot."""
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


def bead(name, r, z, radius, col, mat, steps=160):
    """A thin torus: gold trim line."""
    prof = [(r + radius * math.cos(2 * math.pi * k / 10), z + radius * math.sin(2 * math.pi * k / 10)) for k in range(10)]
    return lathe(name, prof, col, [mat], steps=steps, closed=True)


def box(bm, cx, cy, cz, sx, sy, sz, rot_z=0.0, mat=0):
    """Add an axis-aligned box rotated about the world Z axis."""
    geo = bmesh.ops.create_cube(bm, size=1.0)
    verts = geo["verts"]
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=verts)
    bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=verts)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot_z, 3, "Z"), verts=verts)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat


# ---------- base: lacquered body, bowl, trims, deflectors ----------
RIM_Z = 0.18
base_profile = [
    (0.0, -0.03), (1.615, -0.03), (1.63, 0.0), (1.70, 0.012), (1.80, 0.05), (1.88, 0.10), (1.925, 0.15), (1.95, RIM_Z),
    (2.05, RIM_Z), (2.085, 0.165), (2.10, 0.13), (2.10, -0.30), (2.08, -0.33), (0.0, -0.33),
]
lathe("CR_Body", base_profile, BASE, [M["lacquer"], M["bowl"]], mat_of=lambda j: 1 if j < 7 else 0)
bead("CR_TrimLip", 1.95, RIM_Z + 0.004, 0.012, BASE, M["gold"])
bead("CR_TrimRim", 2.045, RIM_Z + 0.004, 0.008, BASE, M["gold"])
bead("CR_TrimTrack", 1.63, 0.004, 0.008, BASE, M["gold"])
lathe("CR_TrimBand", [(2.103, -0.20), (2.108, -0.21), (2.108, -0.25), (2.103, -0.26)], BASE, [M["gold"]])

bm = bmesh.new()
for i in range(8):
    a = 2 * math.pi * (i + 0.5) / 8
    along = i % 2 == 0  # alternate radial / tangential diamonds
    geo = bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=1.0, radius2=0.0, depth=1.0)
    vs = geo["verts"]
    bmesh.ops.scale(bm, vec=(0.10 if along else 0.045, 0.045 if along else 0.10, 0.028), verts=vs)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-17), 3, "Y"), verts=vs)  # lie on the slope
    bmesh.ops.translate(bm, vec=(1.77, 0, 0.052), verts=vs)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Z"), verts=vs)
finish("CR_Deflectors", bm, BASE, [M["gold"]], smooth=False)

# ---------- rotor: number ring, pockets, frets, cone, arms ----------
STEP = 2 * math.pi / 37
SUB = 5
NUM_IN, NUM_OUT, POCKET_IN = 1.28, 1.54, 1.0
FLOOR_Z = -0.06
color_of = lambda n: "green" if n == 0 else ("red" if n in REDS else "black")
slots = ["red", "black", "green", "red_floor", "black_floor", "green_floor"]

bm = bmesh.new()


def arc_quad(r0, r1, a0, a1, z0, z1, mat):
    """One curved strip between two radii; z0 at r0, z1 at r1."""
    for s in range(SUB):
        t0 = a0 + (a1 - a0) * s / SUB
        t1 = a0 + (a1 - a0) * (s + 1) / SUB
        vs = [bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for (r, t, z) in
              ((r0, t0, z0), (r1, t0, z1), (r1, t1, z1), (r0, t1, z0))]
        f = bm.faces.new(vs)
        f.material_index = mat


# Screen angle in Pixi is clockwise from the top (y down); Blender's top view is y up, so mirror.
for i, n in enumerate(ORDER):
    mid = math.pi / 2 - i * STEP
    a0, a1 = mid + STEP / 2, mid - STEP / 2
    c = color_of(n)
    arc_quad(NUM_IN, NUM_OUT, a0, a1, 0.0, 0.0, slots.index(c))
    arc_quad(POCKET_IN, NUM_IN, a0, a1, FLOOR_Z, FLOOR_Z, slots.index(c + "_floor"))
    arc_quad(NUM_IN, NUM_IN, a0, a1, FLOOR_Z, 0.0, slots.index(c))  # inner wall of the number ring
finish("CR_Ring", bm, ROTOR, [M[s] for s in slots], smooth=False)

bm = bmesh.new()
for i in range(37):
    a = math.pi / 2 - (i - 0.5) * STEP
    box(bm, (POCKET_IN + NUM_IN) / 2, 0, (FLOOR_Z + 0.012) / 2, NUM_IN - POCKET_IN, 0.014, 0.012 - FLOOR_Z, rot_z=a)  # fret
    box(bm, (NUM_IN + NUM_OUT) / 2, 0, 0.003, NUM_OUT - NUM_IN, 0.009, 0.008, rot_z=a)  # inlay line
finish("CR_Frets", bm, ROTOR, [M["gold"]], smooth=False)

bead("CR_RingOuter", NUM_OUT + 0.004, 0.004, 0.012, ROTOR, M["gold"])
bead("CR_RingMid", NUM_IN, 0.006, 0.008, ROTOR, M["gold"])
bead("CR_RingInner", POCKET_IN, FLOOR_Z + 0.07, 0.014, ROTOR, M["gold"])
lathe("CR_Skirt", [(NUM_OUT + 0.012, 0.0), (1.60, -0.02), (1.60, -0.05)], ROTOR, [M["black"]])
CONE_TOP = 0.20
lathe("CR_Cone", [(POCKET_IN, FLOOR_Z), (POCKET_IN, FLOOR_Z + 0.06), (0.9, 0.035), (0.6, 0.12), (0.36, 0.18), (0.0, CONE_TOP)],
      ROTOR, [M["cone"]])

bm = bmesh.new()
for i in range(4):
    a = math.pi / 4 + i * math.pi / 2
    geo = bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.02, radius2=0.02, depth=0.62)
    vs = geo["verts"]
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90 + 13), 3, "Y"), verts=vs)
    bmesh.ops.translate(bm, vec=(0.6, 0, 0.15), verts=vs)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Z"), verts=vs)
    ball = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.05)
    bmesh.ops.translate(bm, vec=(0.9, 0, 0.09), verts=ball["verts"])
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Z"), verts=ball["verts"])
finish("CR_Arms", bm, ROTOR, [M["gold"]])

# ---------- turret: gold column and a faceted crystal ----------
turret = [(0.0, 0.0), (0.34, 0.0), (0.34, 0.03), (0.27, 0.06), (0.14, 0.085), (0.105, 0.11), (0.105, 0.19), (0.15, 0.215),
          (0.215, 0.235), (0.215, 0.265), (0.15, 0.285), (0.09, 0.31), (0.085, 0.36), (0.12, 0.38), (0.12, 0.40), (0.0, 0.40)]
lathe("CR_Column", [(r, CONE_TOP - 0.01 + z) for (r, z) in turret], TURRET, [M["gold"]], steps=96)

bm = bmesh.new()
z0 = CONE_TOP + 0.385
bottom, girdle, top = z0, z0 + 0.15, z0 + 0.38
tip, base_pt = bm.verts.new((0, 0, top)), bm.verts.new((0, 0, bottom))
hexagon = [bm.verts.new((0.125 * math.cos(math.pi / 6 + k * math.pi / 3), 0.125 * math.sin(math.pi / 6 + k * math.pi / 3), girdle))
           for k in range(6)]
for k in range(6):
    bm.faces.new((tip, hexagon[k], hexagon[(k + 1) % 6]))
    bm.faces.new((base_pt, hexagon[(k + 1) % 6], hexagon[k]))
finish("CR_Gem", bm, TURRET, [M["gem"]], smooth=False)

# ---------- cameras ----------
def camera(name, loc, ortho_scale):
    cam = bpy.data.cameras.new(name)
    cam.type = "ORTHO"
    cam.ortho_scale = ortho_scale
    cam.clip_end = 100
    ob = bpy.data.objects.new(name, cam)
    RIG.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


elev = math.asin(TILT)
D = 12
camera("CR_CamTilt", (0, -D * math.cos(elev), D * math.sin(elev)), 4.6)  # aimed at the rotor plane centre
camera("CR_CamTop", (0, -0.0001, D), 3.3)
scene.camera = bpy.data.objects["CR_CamTilt"]


# ---------- lights: softboxes for long highlights on lacquer and gold ----------
def area(name, loc, size, power, color, target=(0, 0, 0)):
    li = bpy.data.lights.new(name, "AREA")
    li.shape = "RECTANGLE"
    li.size, li.size_y = size
    li.energy = power
    li.color = color
    ob = bpy.data.objects.new(name, li)
    RIG.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


area("CR_Key", (-4.5, -3.5, 5.5), (5, 3), 900, (1.0, 0.95, 0.88))        # upper left, warm
area("CR_Rim", (4.5, 4.0, 3.0), (5, 2), 700, (0.55, 0.95, 1.0))           # back right, cyan
area("CR_Fill", (3.0, -5.0, 2.0), (4, 2), 260, (0.75, 0.6, 1.0))          # front right, violet
area("CR_Top", (0, 0, 7.0), (7, 7), 420, (1.0, 1.0, 1.0))                 # overhead: the only light for the rotor pass

world = bpy.data.worlds.get("CR_World") or bpy.data.worlds.new("CR_World")
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = lin(0x1A1030)
bg.inputs["Strength"].default_value = 0.6
scene.world = world

# ---------- render settings ----------
scene.render.engine = "CYCLES"
scene.cycles.samples = 96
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

print("CrystalRush built:", {c.name: len(c.objects) for c in (BASE, ROTOR, TURRET, RIG)})
