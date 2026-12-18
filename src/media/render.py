"""Trusted Blender driver. All scene parameters are validated by Genie."""
import json
import math
import bpy
from mathutils import Vector


def rgb(value):
    return [pow(int(value[i:i + 2], 16) / 255, 2.2) for i in (1, 3, 5)]


with open("project.json", encoding="utf8") as source:
    plan = json.load(source)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = rgb(plan["background"])
scene.render.engine = "CYCLES"
scene.cycles.samples = 6
scene.cycles.use_denoising = False
scene.cycles.device = "CPU"
scene.render.resolution_x = plan["width"]
scene.render.resolution_y = plan["height"]
scene.render.resolution_percentage = 100
scene.render.fps = plan["fps"]
scene.frame_end = max(2, round(plan["duration"] * plan["fps"]))
scene.render.image_settings.file_format = "PNG"
bpy.ops.object.camera_add(location=plan["camera"])
scene.camera = bpy.context.object
scene.camera.rotation_euler = (-Vector(plan["camera"])).to_track_quat("-Z", "Y").to_euler()
bpy.ops.object.light_add(type="POINT", location=plan["light"])
bpy.context.object.data.energy = 1800
mesh = bpy.ops.mesh
for item in plan["objects"]:
    {"cube": mesh.primitive_cube_add, "sphere": mesh.primitive_uv_sphere_add,
     "torus": mesh.primitive_torus_add, "cone": mesh.primitive_cone_add,
     "cylinder": mesh.primitive_cylinder_add,
     "plane": mesh.primitive_plane_add}[item["shape"]](location=item["location"])
    obj = bpy.context.object
    obj.scale = item["scale"]
    obj.rotation_euler = [math.radians(x) for x in item["rotation"]]
    obj.keyframe_insert(data_path="rotation_euler", frame=1)
    obj.rotation_euler.z += math.radians(item["spin"])
    obj.keyframe_insert(data_path="rotation_euler", frame=scene.frame_end)
    mat = bpy.data.materials.new("Finish")
    mat.diffuse_color = rgb(item["color"]) + [1]
    mat.metallic = item["metallic"]
    mat.roughness = item["roughness"]
    obj.data.materials.append(mat)
scene.frame_set(1)
assert scene.camera and not bpy.data.libraries and len(scene.objects) == len(plan["objects"]) + 2
scene.render.filepath = "//frame-"
bpy.ops.wm.save_as_mainfile(filepath="/work/scene.blend")
bpy.ops.export_scene.gltf(filepath="/work/scene.glb", export_format="GLB",
                          export_cameras=True, export_lights=True)
if plan["format"] == "mp4":
    bpy.ops.render.render(animation=True)
else:
    scene.render.filepath = "/work/frame-0001.png"
    bpy.ops.render.render(write_still=True)
