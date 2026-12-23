# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "trimesh", "fast-simplification"]
# ///
"""Shrink shells/<name> into what the browser loads: public/shells/<name>/{room.glb,skin.glb,clay.i8}.gz and shell.json

  uv run --script pipeline/pack.py cat

skin.glb  the raw generated mesh in millimetres, minus the faces that hang in the opened neck
room.glb  the inner wall with fewer faces
"""
import gzip, json, sys
from pathlib import Path
import numpy as np, trimesh
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent
name = sys.argv[1]
src, out = ROOT / "shells" / name, ROOT / "public/shells" / name
out.mkdir(parents=True, exist_ok=True)
info = json.loads((src / "shell.json").read_text())
g = info["grid"]
clay = np.fromfile(src / "clay.i8", np.int8).reshape(g["dims"]).astype(np.float32) * g["mmPerStep"]
at = lambda p: ndi.map_coordinates(clay, ((p - g["origin"]) / g["voxelMm"]).T, order=1, mode="nearest")

skin = trimesh.load(ROOT / f"models/{name}-raw.glb", force="mesh")
skin.apply_scale(info["scaleMmPerUnit"])
skin.update_faces(np.abs(at(skin.triangles_center)) < 0.8 * g["voxelMm"])  # on the finished clay, not in the new hole
skin.remove_unreferenced_vertices()
room = trimesh.load(src / "cavity.glb", force="mesh", process=False)
room = trimesh.Trimesh(room.vertices, room.faces).simplify_quadric_decimation(face_count=45000)

for file, data in [("skin.glb", trimesh.Trimesh(skin.vertices, skin.faces, process=False).export(file_type="glb")),
                   ("room.glb", trimesh.Trimesh(room.vertices, room.faces, process=False).export(file_type="glb")),
                   ("clay.i8", (src / "clay.i8").read_bytes())]:
    (out / f"{file}.gz").write_bytes(gzip.compress(data, 9, mtime=0))
    print(name, file, len(data), "->", (out / f"{file}.gz").stat().st_size)
(out / "shell.json").write_text((src / "shell.json").read_text())
print("faces: skin", len(skin.faces), "room", len(room.faces))
