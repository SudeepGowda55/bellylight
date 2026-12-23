# Stop test: does the angled lens earn its place?

Written and committed before any coverage number was measured. Thresholds are not changed afterwards.
A bug fix after a measurement gets a note at the end with the reason.

## Pass rule (all must hold)

1. **One hollow body.** The body and the head are one connected space (6-connected voxels). Legs and small parts may be cut off, but are listed.
2. **Usable neck opening.** The opening joins that space, is at least 10 mm wide (twice the rod), lets the rod in at least 40 mm along the neck axis, and lets it tilt at least 15 degrees in at least half of all directions round the axis.
3. **The lens matters.** The 30-degree lens can photograph at least 15% of the inside wall that the straight lens cannot.

If one fails, the shell fails.

## Shell

- Raw model scaled by one factor so its height is the museum's 203 mm. Width and depth are reported against 101 x 152 mm, not stretched to fit.
- Signed distance field on a 1 mm voxel grid.
- Cavity = everything deeper than the wall thickness, **5 mm**, below the outer skin. Only the space that holds the body is kept.
- The mouth plane and neck axis are fitted to the highest points of the rim. The generated neck is only a dimple, so a straight round hole is cut along that axis into the cavity. Its radius is the smaller of the dimple's radius at half depth and the neck's narrowest outer radius minus one wall thickness.
- The inside, the wall thickness and the hole are invented. The outside is a generated model of a real pot.

## Rod

- Straight, 5 mm thick, always passes through one fixed point: the centre of the rim. It slides, swings and rolls, nothing else.
- It must stay 2.5 mm clear of all clay along its whole length, including 200 mm of handle outside the pot (so the head can block it).
- Only directions that can be reached from each other with the tip pulled back to the pivot count.
- Sampled every 2 degrees and every 2 mm of depth.
- The lens sits at the tip and looks 0 or 30 degrees off the rod. Roll is free and unlimited.

## A wall patch counts as photographable if one reachable pose has

- nothing between lens and patch,
- the patch within 10 degrees of the picture centre,
- the patch square-on within 30 degrees,
- the patch 10 to 60 mm from the lens. Closer than 10 mm shows only a smear of clay; further than 60 mm is a wide view, not a photo of that patch.

Patches are the vertices of the cavity mesh weighted by area. The share is of the whole inside wall of the kept space, hollow legs included, without the wall of the cut hole.

## Also reported, never used to pass

- The same with 4 mm and 6 mm walls, and with a distance limit of 90 mm.
- A rerun at 1 degree and 1 mm. If the 30-only share moves more than 2 points, the main number is not settled and that is said.

## Amendments

- After the first run (30-only share 20.1%, already a pass): the tilt check in rule 2 counted directions where the tip never left the mouth, so it could not fail. It now counts only directions that let the rod in at least 40 mm. This is stricter. The lens thresholds and the coverage method did not change.
- Before the bird and the frog were measured: the neck-width search mistook the ragged inside of an open spout for the outside of the neck, and long necks were not followed all the way down. Both fixed. The cat's distance field came out byte for byte the same.

## Results, 23 December 2026

Share of the inside wall that can be photographed, 5 mm wall, real size:

| Shell | One hollow body | Hole | Tilt with the rod 40 mm in | Straight | 30 degrees | Only 30 degrees | Verdict |
|---|---|---|---|---|---|---|---|
| Cat | yes, nothing cut off | 29.5 mm | 32 to 37 degrees, all round | 16.7% | 36.8% | **20.1%** | **pass** |
| Bird | yes, foot and handle solid | 10.5 mm (cut through the floor of a spout already open 15 mm wide and 62 mm deep) | 15 degrees in 6% of directions | 0.6% | 5.1% | 4.6% | fail: long narrow spout |
| Frog | yes | 2 mm | none, the rod does not fit | 0.8% | 1.8% | 1.0% | fail: neck too thin for a 5 mm wall |

Cat, other settings (30-only share): 4 mm wall 19.3%, 6 mm wall 20.8%, distance up to 90 mm 19.8%, finer sampling of 1 degree and 1 mm 20.7% against 20.3% on the same quarter of the patches.
A separate throwaway check with exact triangle ray casts and random poses on 1,500 random patches gave 15.5%, 35.4% and 19.9%.

Not planned beforehand, for design only:

- The cat's head room is 24% of its wall, and **no photo of it counts** with a straight, 30-degree or 70-degree lens. All 30-degree cards must be in the body or at the tops of the legs.
- A 70-degree lens on the cat reaches 51.1%.
- The frog at twice its real size still fails: 13.5 mm hole, 3.9% only for the 30-degree lens.

Cat size after scaling: 102.0 x 203.0 x 147.9 mm against the museum's 101 x 203 x 152.

## The two jaguars, measured later the same day

Meshy left both mouths wide open, so there is no dimple to cut through. `hollow.py` got an `open` setting: it first fills the hollow the generator made, then hollows the filled shape with the same 5 mm wall as every other animal. The cat's files came out byte for byte the same after this change. Pass rule and thresholds: unchanged.

At real size, on a 2 mm grid:

| Shell | Mouth | Straight | 30 degrees | Only 30 degrees | Verdict |
|---|---|---|---|---|---|
| Jaguar, 295 mm tall | 110 mm | 21.1% | 51.1% | **30.0%** | **pass** |
| Standing jaguar, 346 mm tall | 111.5 mm | 13.1% | 44.0% | **30.9%** | **pass** |

Those mouths are so wide that the rod can lean almost flat (tilt over 86 degrees), so the neck rule says little here.
In the game a flat lid, which is invented, closes the mouth and holds the rod at the middle of the rim.

At the size the game uses (jaguar 60%, standing jaguar 55%, so one small lamp can fill the room), 5 mm wall, 1 mm grid:

| Shell | Mouth | Tilt with the rod 40 mm in | Straight | 30 degrees | Only 30 degrees | Verdict |
|---|---|---|---|---|---|---|
| Jaguar, 177 mm tall | 62 mm | 49 to 54 degrees | 22.2% | 53.6% | **31.4%** | **pass** |
| Standing jaguar, 190 mm tall | 57 mm | 45 to 52 degrees | 13.5% | 43.2% | **29.9%** | **pass** |

Their feet are solid at this size, and two small bubbles in the jaguar (230 and 178 cubic mm) were filled with clay.
