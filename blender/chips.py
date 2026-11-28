# Crystal Rush: the five casino chips, modelled and rendered top-down into one strip.
#
#   python3 blender/chips.py [out_png] [size] [samples]
#
# Runs headless with the `bpy` Python module (pip install bpy) or inside Blender. The strip is
# ordered like CHIP_VALUES in src/game/constants.ts (0.5, 1, 5, 25, 100) and the colours are the
# classic set from the same file. The game squashes the top view itself for the tilted table.
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
args = [a for a in sys.argv[1:] if not a.startswith("-")] if "chips.py" in " ".join(sys.argv) else []
OUT = args[0] if len(args) > 0 else os.path.join(HERE, "..", "src", "assets", "classic", "chips.png")
SIZE = int(args[1]) if len(args) > 1 else 192
SAMPLES = int(args[2]) if len(args) > 2 else 96
FONT_PATH = os.path.join(HERE, "fonts", "Unbounded-900.ttf")  # OFL

# label, face, edge inserts, text
CHIPS = [("½", 0xD9D6CF, 0x8A8F9C, 0x1A1A1E), ("1", 0x2447B8, 0xF2F2F2, 0xFFFFFF), ("5", 0xC8151F, 0xF2F2F2, 0xFFFFFF),
         ("25", 0x1F8A3C, 0xF2F2F2, 0xFFFFFF), ("100", 0x17171A, 0xF2F2F2, 0xFFFFFF)]


def lin(hex_color, k=1.0):
    out = []
    for shift in (16, 8, 0):
        c = ((hex_color >> shift) & 255) / 255 * k
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def clay(name, color, k=1.0, rough=0.42):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color, k)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = 0.25
    return m


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
font = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
SPACING = 2.2  # chips sit side by side along X; one render captures the whole strip


def cyl(material, r, depth, loc, verts=96):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc)
    ob = bpy.context.object
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(40))
    except Exception:
        pass
    return ob


for i, (label, face_hex, edge_hex, text_hex) in enumerate(CHIPS):
    x = (i - (len(CHIPS) - 1) / 2) * SPACING
    face, ring, inlay = clay(f"Face{i}", face_hex), clay(f"Ring{i}", face_hex, 0.8), clay(f"Inlay{i}", face_hex, 1.06, rough=0.3)
    edge, ink = clay(f"Edge{i}", edge_hex), clay(f"Ink{i}", text_hex, rough=0.5)
    body = cyl(face, 1.0, 0.16, (x, 0, 0))
    bevel = body.modifiers.new("Bevel", "BEVEL")
    bevel.width, bevel.segments = 0.035, 4
    for k in range(8):  # edge inserts: blocks set into the rim, a hair proud of the face
        a = k * math.pi / 4
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x + 0.86 * math.cos(a), 0.86 * math.sin(a), 0.004), rotation=(0, 0, a))
        ob = bpy.context.object
        ob.scale = (0.25, 0.3, 0.162)
        ob.data.materials.append(edge)
    cyl(ring, 0.72, 0.166, (x, 0, 0))       # moulded ring
    for k in range(16):                    # pips on the ring
        a = (k + 0.5) * math.pi / 8
        cyl(edge, 0.034, 0.17, (x + 0.645 * math.cos(a), 0.645 * math.sin(a), 0), verts=16)
    cyl(edge, 0.585, 0.168, (x, 0, 0))      # thin light line around the inlay
    cyl(inlay, 0.56, 0.172, (x, 0, 0))
    cu = bpy.data.curves.new(f"Label{i}", "FONT")
    cu.body, cu.align_x, cu.align_y = label, "CENTER", "CENTER"
    cu.size = {1: 0.74, 2: 0.6, 3: 0.44}[len(label)]
    cu.extrude = 0.004
    if font:
        cu.font = font
    cu.materials.append(ink)
    text = bpy.data.objects.new(f"Label{i}", cu)
    text.location = (x, -0.02, 0.087)
    scene.collection.objects.link(text)

cam = bpy.data.cameras.new("Cam")
cam.type, cam.ortho_scale = "ORTHO", SPACING * len(CHIPS)
cam_ob = bpy.data.objects.new("Cam", cam)
scene.collection.objects.link(cam_ob)
cam_ob.location = (0, 0, 5)
scene.camera = cam_ob


def area(loc, size, power, color=(1, 1, 1)):
    li = bpy.data.lights.new("Area", "AREA")
    li.size, li.energy, li.color = size, power, color
    ob = bpy.data.objects.new("Area", li)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# Light from the upper left, like the table render; a wide soft fill keeps the faces readable.
area((-4, 5, 6), 9, 1150, (1.0, 0.96, 0.9))
area((5, -4, 5), 10, 380, (0.85, 0.92, 1.0))
world = bpy.data.worlds.new("World")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.05, 0.06, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
scene.world = world
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = SIZE * len(CHIPS), SIZE
scene.render.filepath = os.path.abspath(OUT)
bpy.ops.render.render(write_still=True)
print("rendered chips", OUT)
