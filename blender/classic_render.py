# Crystal Rush, classic set: render every pass and export the table layout as seen by the camera.
# Run after classic_build.py. Output goes to ~/Projects/crystal-rush-renders/classic.
#
#   wheel_base.png, wheel_turret.png   tilted orthographic camera, same framing
#   wheel_rotor.png                    top-down; the game squashes and spins it
#   table_land.png / table_port.png    the two tables, transparent background
#   floor.png                          the room floor, through the landscape table camera
#   layout.json                        every bet spot's corners in frame coordinates (0..1),
#                                      so the game's hit areas match the printed cloth exactly
import bpy, os, json, time, sys
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

OUT = os.path.expanduser("~/Projects/crystal-rush-renders/classic")
os.makedirs(OUT, exist_ok=True)
scene = bpy.data.scenes["CrystalRushClassic"]
C = bpy.data.collections
ART = ["CC_W_BASE", "CC_W_ROTOR", "CC_W_TURRET", "CC_T_LAND", "CC_T_PORT", "CC_FLOOR"]
LIGHTS = ["CC_L_WHEEL", "CC_L_RING", "CC_L_LAND", "CC_L_PORT", "CC_L_FLOOR"]
LAND_AT, PORT_AT = Vector((100, 0, 0)), Vector((200, 0, 0))


def render(name, art, lights, cam, size, transparent=True, samples=256, world=0.16):
    t = time.time()
    for n in ART:
        C[n].hide_render = n not in art
    for n in LIGHTS:
        C[n].hide_render = n not in lights
    bg = bpy.data.worlds["CC_World"].node_tree.nodes["Background"].inputs["Strength"]
    bg.default_value = world
    scene.camera = bpy.data.objects[cam]
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.film_transparent = transparent
    scene.cycles.samples = samples
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True, scene=scene.name)
    print("rendered", name, round(time.time() - t, 1), "s")


def export_layout():
    data = eval(scene["cc_layout"])
    out = {"gemZ": scene["cc_gem_z"]}
    for key, at, cam, size in (("land", LAND_AT, "CC_CamLand", LAND_SIZE), ("port", PORT_AT, "CC_CamPort", PORT_SIZE)):
        scene.camera = bpy.data.objects[cam]
        scene.render.resolution_x, scene.render.resolution_y = size
        bpy.context.view_layer.update()
        h = data[key]["h"]

        def frame(tx, ty):
            v = world_to_camera_view(scene, scene.camera, Vector((at.x + tx, at.y + (h - ty), 0.0)))
            return [round(v.x, 6), round(1 - v.y, 6)]

        spots = {}
        for name, (tx, ty, tw, th) in data[key]["cells"].items():
            spots[name] = {"quad": [frame(tx, ty), frame(tx + tw, ty), frame(tx + tw, ty + th), frame(tx, ty + th)],
                           "c": frame(tx + tw / 2, ty + th / 2)}
        out[key] = {"frame": list(size), "spots": spots}
    json.dump(out, open(os.path.join(OUT, "layout.json"), "w"))
    print("layout exported", len(out["land"]["spots"]), len(out["port"]["spots"]))


LAND_SIZE, PORT_SIZE = (2560, 1440), (1280, 1624)
WHEEL_SIZE, ROTOR_SIZE = (2304, 1664), (1664, 1664)  # twice the largest on-screen size at 1x, for 2x displays
PASSES = {
    "base": lambda: render("wheel_base.png", ["CC_W_BASE"], ["CC_L_WHEEL"], "CC_CamTilt", WHEEL_SIZE),
    "turret": lambda: render("wheel_turret.png", ["CC_W_TURRET"], ["CC_L_WHEEL"], "CC_CamTilt", WHEEL_SIZE),
    "rotor": lambda: render("wheel_rotor.png", ["CC_W_ROTOR"], ["CC_L_RING"], "CC_CamTop", ROTOR_SIZE, world=0.1),
    "style": lambda: render("wheel_style.png", ["CC_W_BASE", "CC_W_ROTOR", "CC_W_TURRET"], ["CC_L_WHEEL"], "CC_CamTilt", WHEEL_SIZE),
    "land": lambda: render("table_land.png", ["CC_T_LAND"], ["CC_L_LAND"], "CC_CamLand", LAND_SIZE, world=0.14),
    "port": lambda: render("table_port.png", ["CC_T_PORT"], ["CC_L_PORT"], "CC_CamPort", PORT_SIZE, world=0.14),
    "floor": lambda: render("floor.png", ["CC_FLOOR"], ["CC_L_FLOOR"], "CC_CamFloor", (1920, 1200), transparent=False, samples=96, world=0.05),
    "layout": export_layout,
}


def run(*names):
    for n in names or PASSES:
        PASSES[n]()
    for n in ART + LIGHTS:
        C[n].hide_render = False
    scene.camera = bpy.data.objects["CC_CamTilt"]
    scene.render.resolution_x, scene.render.resolution_y = 1152, 832
    scene.render.film_transparent = True


bpy.app.driver_namespace["cc_run"] = run
if __name__ == "__main__":
    run()
