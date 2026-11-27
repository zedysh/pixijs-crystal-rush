# Crystal Rush: render the wheel passes built by wheel_build.py.
# Output: base.png and turret.png (tilted camera, same framing), rotor.png (top-down), styleframe.png.
# The game composites them in src/game/scene/Wheel.ts: the rotor is squashed by WHEEL_TILT and spun.
import bpy, os

OUT = os.path.expanduser("~/Projects/crystal-rush-renders")
os.makedirs(OUT, exist_ok=True)
scene = bpy.data.scenes["CrystalRush"]
cols = {n: bpy.data.collections[n] for n in ("CR_BASE", "CR_ROTOR", "CR_TURRET")}
lights = {n: bpy.data.objects[n] for n in ("CR_Key", "CR_Rim", "CR_Fill", "CR_Top")}


def render(name, show, cam, size, only_top=False):
    for n, c in cols.items():
        c.hide_render = n not in show
    for n, ob in lights.items():
        ob.hide_render = only_top and n != "CR_Top"
    top = bpy.data.lights["CR_Top"]
    world = bpy.data.worlds["CR_World"].node_tree.nodes["Background"].inputs["Strength"]
    saved = (top.energy, world.default_value)
    if only_top:  # the rotor spins, so it gets rotation-invariant light: overhead and ambient only
        top.energy, world.default_value = 520, 0.7
    scene.camera = bpy.data.objects[cam]
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True, scene=scene.name)
    top.energy, world.default_value = saved
    for c in cols.values():
        c.hide_render = False
    for ob in lights.values():
        ob.hide_render = False
    scene.camera = bpy.data.objects["CR_CamTilt"]
    scene.render.resolution_x, scene.render.resolution_y = 1152, 832
    print("rendered", name)


PASSES = {
    "base": lambda: render("base.png", {"CR_BASE"}, "CR_CamTilt", (1152, 832)),
    "turret": lambda: render("turret.png", {"CR_TURRET"}, "CR_CamTilt", (1152, 832)),
    "rotor": lambda: render("rotor.png", {"CR_ROTOR"}, "CR_CamTop", (832, 832), only_top=True),
    "styleframe": lambda: render("styleframe.png", {"CR_BASE", "CR_ROTOR", "CR_TURRET"}, "CR_CamTilt", (1152, 832)),
}

if __name__ == "__main__":
    for run in PASSES.values():
        run()
