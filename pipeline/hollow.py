# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "scikit-image", "trimesh"]
# ///
"""Turn models/<name>-raw.glb into a hollow pot the game can put a rod into.

  uv run --script pipeline/hollow.py cat [wall_mm=5] [out_dir=shells/cat]

Writes cavity.glb  inner wall, normals pointing into the room, _WALL = 0 on the cut hole
       clay.i8     signed distance to clay, 0.1 mm per step, positive in free space, [x][y][z] order
       shell.json  grid, scale, pivot, neck axis, what is connected
All in millimetres, raw model axes (y up), origin where the raw model has it.
"""
import json, sys
from pathlib import Path
import numpy as np, trimesh
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

ROOT = Path(__file__).resolve().parent.parent
name = sys.argv[1]
WALL = float(sys.argv[2]) if len(sys.argv) > 2 else 5.0
OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / "shells" / name
cfg = json.loads((ROOT / "pipeline/animals.json").read_text())[name]
VOX, PAD, FAR = cfg.get("voxelMm", 1.0), 6, 12.7
OPEN = cfg.get("open", False)  # the generator left the mouth open instead of closing it with a dimple

mesh = trimesh.load(ROOT / f"models/{name}-raw.glb", force="mesh")
assert mesh.is_watertight, "raw mesh is not closed: inside and outside are undefined"
scale = cfg["scaleTo"]["mm"] / mesh.extents[cfg["scaleTo"]["axis"]]
mesh.apply_scale(scale)
lo = mesh.bounds[0] - PAD
dims = np.ceil((mesh.extents + 2 * PAD) / VOX).astype(int) + 1
grid = np.stack(np.meshgrid(*[np.arange(n, dtype=np.float32) for n in dims], indexing="ij"), -1) * VOX + lo.astype(np.float32)


def winding(m):
    """Inside test: count signed surface crossings along every z column of the grid."""
    t = (m.triangles - lo) / VOX + [1.3e-5, 2.7e-5, 0]  # nudge so no column hits an edge exactly
    a, b, c = t[:, 0], t[:, 1], t[:, 2]
    p0 = np.ceil(t[:, :, :2].min(1)).astype(int)
    n = np.maximum(np.floor(t[:, :, :2].max(1)).astype(int) - p0 + 1, 0)
    count = n[:, 0] * n[:, 1]
    i = np.repeat(np.arange(len(t)), count)
    k = np.arange(count.sum()) - np.repeat(np.cumsum(count) - count, count)
    x, y = p0[i, 0] + k // n[i, 1], p0[i, 1] + k % n[i, 1]
    cross = lambda u, v: u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    area = cross((b - a)[:, :2], (c - a)[:, :2])[i]
    q = np.stack([x, y], 1) - a[i, :2]
    with np.errstate(divide="ignore", invalid="ignore"):
        v = cross(q, (c - a)[i, :2]) / area
        w = cross((b - a)[i, :2], q) / area
    hit = (v >= 0) & (w >= 0) & (v + w <= 1)
    z = (a[i, 2] + v * (b - a)[i, 2] + w * (c - a)[i, 2])[hit]
    count = np.zeros(dims, np.int16)
    np.add.at(count, (x[hit], y[hit], np.ceil(z).astype(int)), -np.sign(area[hit]).astype(np.int16))
    return np.cumsum(count, 2) > 0


def distance(m, positive):
    """Distance from every voxel to the mesh, cut off at FAR, positive where told."""
    pts = trimesh.sample.sample_surface(m, 1_500_000, seed=1)[0]
    tree = cKDTree(pts)
    d = np.stack([tree.query(g, distance_upper_bound=FAR, workers=4)[0].astype(np.float32) for g in grid])  # by slab, to save memory
    return np.where(positive, 1, -1) * np.minimum(d, FAR).astype(np.float32)


def surface(f):
    v, faces, _, _ = marching_cubes(f, 0.0, gradient_direction="descent")
    return trimesh.Trimesh(v * VOX + lo, faces, process=False)


def at(field, p):
    return ndi.map_coordinates(field, ((np.asarray(p) - lo) / VOX).reshape(-1, 3).T, order=1, mode="nearest").reshape(np.shape(p)[:-1])


inside = winding(mesh)
assert abs(inside.sum() * VOX**3 / mesh.volume - 1) < 0.01, "voxel volume and mesh volume disagree"
# Mouth: highest vertex in each of 36 sectors round the rough point, then a plane through them
mid, axis = np.array(cfg["mouth"]["at"]) * scale, np.array([0.0, 1.0, 0.0])
for _ in range(4):
    u = np.cross(axis, [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(axis, u)
    rel = mesh.vertices - mid
    up, a, b = rel @ axis, rel @ u, rel @ w
    ok = (np.hypot(a, b) < cfg["mouth"]["radius"] * scale) & (abs(up) < 30)
    sector = ((np.arctan2(b, a) / (2 * np.pi) + 0.5) * 36).astype(int) % 36
    rim = np.array([mesh.vertices[np.flatnonzero(ok & (sector == s))[up[ok & (sector == s)].argmax()]] for s in range(36)])
    mid = rim.mean(0)
    axis = np.linalg.svd(rim - mid)[2][2]
    axis *= np.sign(axis[1])

outer = distance(mesh, ~inside)  # positive outside the pot
if OPEN:  # fill what the generator hollowed out itself, so every animal gets the same wall
    below = ~inside & ((grid - mid.astype(np.float32)) @ axis.astype(np.float32) < -2 * VOX)
    pocket, _ = ndi.label(below)
    pocket = pocket == pocket[tuple(np.round((mid - 8 * axis - lo) / VOX).astype(int))]
    assert below[pocket].all() and not any(np.take(pocket, k, n).any() for n in range(3) for k in (0, -1)), "the mouth does not hold water"
    solid = np.where(pocket, -1, outer)
    outer = distance(surface(solid), solid > 0)
deep = -outer - WALL             # positive in the cavity

# Which hollow is the room, and what is cut off from it
label, count = ndi.label(deep > 0)
near = lambda p: np.linalg.norm(grid - np.array(p, np.float32) * scale, axis=-1) < 5
rooms = {k: np.bincount(label[near(p)], minlength=count + 1)[1:] for k, p in cfg["parts"].items()}
main = int(rooms["body"].argmax()) + 1
parts = {k: "solid" if not r.any() else "joined" if r[main - 1] else "cut off" for k, r in rooms.items()}
sizes = np.bincount(label.ravel())
cut = [{"mm3": int(sizes[i] * VOX**3), "at": [round(float(v)) for v in np.array(ndi.center_of_mass(label == i)) * VOX + lo]}
       for i in range(1, count + 1) if i != main and sizes[i] * VOX**3 > 50]
deep[(label > 0) & (label != main)] = -0.1  # fill the other hollows with clay

# Dimple and neck radii, measured out from the axis
turn = np.linspace(0, 2 * np.pi, 72, endpoint=False)
r = np.arange(0, 110 if OPEN else 45, 0.25)
u = np.cross(axis, [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(axis, u)
spoke = (np.cos(turn)[:, None] * u + np.sin(turn)[:, None] * w)[:, None] * r[None, :, None]
ring = lambda t, f: at(f, mid + t * axis + spoke)
depths = np.arange(0, -120, -0.5)
floor = next(t for t in depths[2:] if at(outer, (mid + t * axis)[None])[0] < 0)
dimple = float(r[(ring(floor / 2, outer) < 0).argmax(1)].min())
neck = np.inf
for t in depths[depths < (floor - 1 if OPEN else -2)]:
    air, n = ndi.label(ring(t, outer) > 0)
    open_air = air == np.bincount(air.ravel())[1:].argmax() + 1 if n else air > 0  # largest patch, so not the dimple
    width = float(r[open_air.any(0).argmax()]) if n else np.inf
    if width < dimple:
        continue  # slice still cuts through the rim
    if t < floor and width > 1.5 * neck:
        break  # the neck has opened into the body
    neck = min(neck, width)
bore = min(dimple, neck - WALL - (VOX / 2 if OPEN else 0))
bottom = next((t for t in depths if t < floor and (ring(t, deep)[:, r <= bore] > 0).all()), None)
assert bottom is not None, "the hole never opens fully into the cavity"

rel = grid - mid.astype(np.float32)
t = rel @ axis.astype(np.float32)
rad = np.sqrt(np.maximum((rel**2).sum(-1) - t**2, 0))
hole = np.minimum(np.minimum(bore - rad, t - bottom), 10 - t)


# Distance to the finished clay. The raw-model field would still see the dimple's floor.
free = np.maximum(np.maximum(outer, deep), hole)
clay = distance(surface(free), free > 0)

# Inner wall mesh: cavity plus hole, minus the part of the hole that hangs in open air
room = np.maximum(deep, hole)
cav = surface(room)
cav.update_faces(at(outer, cav.triangles_center) < -0.2)
cav.remove_unreferenced_vertices()
normal = np.stack([at(g, cav.vertices) for g in np.gradient(room)], -1)
normal /= np.linalg.norm(normal, axis=1)[:, None] + 1e-9
wall = (np.abs(at(deep, cav.vertices)) < 0.3).astype(np.float32)
out = trimesh.Trimesh(cav.vertices, cav.faces, vertex_normals=normal, process=False)
out.vertex_attributes["_WALL"] = wall
assert (np.einsum("ij,ij->i", out.face_normals, normal[out.faces[:, 0]]) > 0).mean() > 0.98, "faces point the wrong way"

OUT.mkdir(parents=True, exist_ok=True)
out.export(OUT / "cavity.glb", include_normals=True)
np.clip(np.round(clay * 10), -127, 127).astype(np.int8).tofile(OUT / "clay.i8")
info = {
    "name": name, **({"open": True} if OPEN else {}), "wallMm": WALL, "scaleMmPerUnit": round(float(scale), 4),
    "sizeMm": np.round(mesh.extents, 1).tolist(), "museumMm": cfg.get("museumMm"),
    "grid": {"dims": dims.tolist(), "origin": np.round(lo, 4).tolist(), "voxelMm": VOX, "mmPerStep": 0.1},
    "pivot": np.round(mid, 3).tolist(), "neckAxis": np.round(axis, 5).tolist(),
    "hole": {"radiusMm": round(bore, 2), "bottomMm": float(bottom), "dimpleRadiusMm": dimple, "dimpleDepthMm": float(-floor), "neckOuterRadiusMm": round(neck, 2)},
    "roomMm3": int(sizes[main] * VOX**3), "roomLowMm": np.round(cav.bounds[0], 1).tolist(), "roomHighMm": np.round(cav.bounds[1], 1).tolist(),
    "parts": parts, "cutOff": cut, "faces": len(out.faces),
}
(OUT / "shell.json").write_text(json.dumps(info, indent=1) + "\n")
print(json.dumps(info))
