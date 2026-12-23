# Bellylight

**[Play it at bellylight.vercel.app](https://bellylight.vercel.app)**. No sign-in.

You get a photo taken inside a hollow clay cat. Slide a lamp and a tiny camera down the hole in its back and take the same photo. The catch: the camera looks 30 degrees off to one side of the rod, so you roll it to see round corners. The clay glows from outside wherever your lamp is.

Twelve photos in three animals. It runs in the browser with a mouse, a keyboard or one finger.

| | Mouse | Keyboard | Touch |
|---|---|---|---|
| Turn the lens | drag the ring | A, D | drag the ring |
| Slide the rod | wheel, or the slider | W, S | the slider |
| Swing the rod | drag the picture | arrow keys | drag the picture |
| Take the photo | round button | Space | round button |
| Lay the photo over your picture | press on it | hold C | press on it |

## Run it

```
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. Link previews need the site's full address: set `SITE_URL` when you build. On Vercel it is filled in by itself.

## How a level is made

1. A photo that the Cleveland Museum of Art released as CC0 goes into Meshy 6 Lite, which returns a closed, untextured shape: `models/<name>-raw.glb`.
2. `uv run --script pipeline/hollow.py <name>` scales it, hollows it with a 5 mm wall, and cuts the neck open. It writes the distance field that stops the rod at the walls.
3. `node pipeline/measure.js shells/<name> 2 2 60 1 shells/<name>/coverage.bin` works out which parts of the inside wall each lens can photograph.
4. `uv run --script pipeline/pack.py <name>` shrinks the files for the browser.
5. `node pipeline/cards.js <name>` puts small landmarks on the walls, tries about a million rod positions, and keeps photos that are reachable, show at least two landmarks and cannot be taken with a straight lens. The last card of each animal looks into a hollow leg or head named in `animals.json`; the script finds the pose for it.

A new animal is one raw model and one entry in `pipeline/animals.json`: scale, rough mouth position, a few named parts, colours, where the animal sits in its photo, and the pocket for its last card. Then run the four commands. The game lists every animal that has a `look`.

Not every animal works. The rule and all results, the two failures included, are in [docs/stop-test.md](docs/stop-test.md).

## What is real and what is not

Real: the museum photos, sizes and descriptions. Generated: the 3D shapes, which are likenesses made from one photo each, not scans. Invented: everything inside, the wall thickness, the glow, the lids on the two jaguars and the things living in the walls. The jaguars are shown at 60% and 55% of their real size.

Angled lenses are standard in keyhole surgery, and simulators for them already exist, for example the free [TMJ arthroscopy simulator](https://github.com/sherifsamy0006/tmj-arthroscopy-simulator). This is a puzzle and does not train anyone for surgery.

## Credits

- Models generated with [Meshy](https://www.meshy.ai), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), then scaled, hollowed and cut open here
- Photos: [Feline Vessel 2009.9](https://clevelandart.org/art/2009.9), [Animal Effigy Vessel 1997.3](https://clevelandart.org/art/1997.3), [Vessel: Jaguar(?) 1969.108](https://clevelandart.org/art/1969.108), Cleveland Museum of Art, CC0. The museum has no part in this project.
- [three.js](https://threejs.org) (MIT), Rakkas and Afacad (SIL Open Font License)

Code: [MIT](LICENSE).
