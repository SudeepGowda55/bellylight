// Put lodgers on the inside wall, then search rod poses for photos worth asking for.
//   node pipeline/measure.js shells/cat 2 2 60 1 shells/cat/coverage.bin
//   node pipeline/cards.js cat
// Writes public/shells/<name>/level.json
import { readFileSync, writeFileSync } from 'node:fs'
import { travel, maxDepth, LEAN } from '../src/rod.js'
import { add, sub, dot, unit, turn, angle, anyUp, lookOf, headUpOf, tipOf, judge } from '../src/score.js'
import { KINDS } from '../src/kinds.js'
import { load, directions } from './load.js'

const name = process.argv[2]
const { spacing, cards: wanted, lessons, finale } = JSON.parse(readFileSync(new URL('animals.json', import.meta.url)))[name].level
const room = load(`shells/${name}`), { field, P, pos, nor, isWall } = room
const cover = readFileSync(`shells/${name}/coverage.bin`) // per wall vertex: 1 straight lens can photograph it, 2 the 30-degree lens can
const { seen } = directions(room, 2.5)
const open = [...seen], roomy = open.filter((o) => o.depth >= LEAN) // the game refuses to swing where the rod has less room
const VIEW = 35, FRAME = 26 // half the lens picture, and how far from its centre a lodger may sit to count, in degrees
let seed = 7
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
const at = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]
const far = (a, b) => Math.hypot(...sub(a, b))
const sees = (p, tip) => { const d = sub(tip, p), l = Math.hypot(...d); return travel(field, p, unit(d), 0, l) >= l }

// Nearest wall vertex, through a 4 mm grid
const cell = (p) => p.map((v) => Math.floor(v / 4)).join(), grid = new Map()
for (let i = 0; i < isWall.length; i++) { const k = cell(at(pos, i)); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]) }
const nearest = (p) => {
  let best = -1, gap = 6
  for (const x of [-4, 0, 4]) for (const y of [-4, 0, 4]) for (const z of [-4, 0, 4])
    for (const i of grid.get(cell([p[0] + x, p[1] + y, p[2] + z])) ?? []) { const d = far(at(pos, i), p); if (d < gap) { gap = d; best = i } }
  return best
}

// Lodgers: random wall spots a lens can see, never closer than `spacing`, neighbours never the same kind
const tips = open.flatMap(({ d, depth }) => Array.from({ length: Math.floor(depth / 12) }, (_, k) => add(P, d, 12 * k + 12))).filter(() => random() < 0.15)
const lodgers = [], kinds = Object.keys(KINDS)
for (let tries = 0; tries < 60000; tries++) {
  const i = Math.floor(random() * isWall.length), p = at(pos, i), n = at(nor, i)
  if (!isWall[i] || lodgers.some((l) => far(l.at, p) < spacing) || travel(field, add(p, n, 1), n, 0, 16) < 15) continue
  // flat enough to sit on: the wall round it faces the same way
  const side = anyUp(n), ring = [0, 90, 180, 270].map((a) => nearest(add(p, turn(side, n, a), 6)))
  if (ring.some((j) => j < 0 || !isWall[j] || angle(at(nor, j), n) > 28)) continue
  if (!tips.some((t) => { const d = sub(t, p), l = Math.hypot(...d); return l < 70 && dot(d, n) > 0.5 * l && sees(add(p, n, 1), t) })) continue
  const score = (k) => lodgers.reduce((s, l) => s + (l.kind === k ? 1 + 4000 / far(l.at, p) ** 2 : 0), random() * 0.5)
  lodgers.push({ kind: kinds.map((k) => [score(k), k]).sort((a, b) => a[0] - b[0])[0][1], at: p, normal: n, spin: Math.floor(random() * 360) })
}
// The last card of each animal looks into a pocket picked by hand: a hollow leg or head. What the lens should find there is put there too
for (const [kind, ...p] of finale.lodgers) { const i = nearest(p); if (i < 0) throw Error(`no wall at ${p}`); lodgers.push({ kind, at: at(pos, i), normal: at(nor, i), spin: 40 }) }

/** What is in the picture: lodgers unblocked, turned to the lens and near enough to the middle. */
function inView(pose, reach = FRAME) {
  const tip = tipOf(P, pose), look = lookOf(pose), list = []
  for (const l of lodgers) {
    const centre = add(l.at, l.normal, 2), d = sub(centre, tip), mm = Math.hypot(...d), off = angle(look, unit(d))
    if (mm > 65 || mm < 12 || off > reach || dot(d, l.normal) > -0.4 * mm || !sees(centre, tip)) continue
    list.push({ l, off, mm, size: KINDS[l.kind].r / mm })
  }
  return list.sort((a, b) => a.off - b.off)
}

let tried = 0
/** The card a pose would make, or null if it is not worth asking for. */
function card(pose) {
  tried++
  const tip = tipOf(P, pose), look = lookOf(pose), mm = travel(field, tip, look, 0, 60)
  if (mm < 20 || mm > 46) return null
  const spot = add(tip, look, mm), i = nearest(spot)
  if (i < 0 || !isWall[i] || angle(at(nor, i), look.map((v) => -v)) > 28) return null
  if (pose.lens ? (cover[i] & 3) !== 2 : !(cover[i] & 1)) return null // angled cards: this patch is out of reach for the straight lens
  if (lodgers.some((l) => { const d = sub(add(l.at, l.normal, 2), tip), m = Math.hypot(...d); return m < 24 && angle(look, unit(d)) < VIEW + 20 })) return null // nothing pressed against the lens
  const view = inView(pose)
  if (view.length < 2 || view[0].off > 13 || new Set(view.map((v) => v.l.kind)).size < 2) return null
  // room to wobble: the rod can move 4 degrees any way and 3 mm deeper
  const side = anyUp(pose.dir)
  for (let a = 0; a < 360; a += 60) if (maxDepth(field, P, turn(pose.dir, turn(side, pose.dir, a), 4)) < pose.depth + 1) return null
  if (maxDepth(field, P, pose.dir) < pose.depth + 3) return null
  const worth = 14 - view[0].off + 40 * Math.min(0.28, view[0].size) + 30 * Math.min(0.28, view[1].size) + 3 * Math.min(4, view.length) - 0.15 * angle(at(nor, i), look.map((v) => -v))
  return { pose, at: spot, normal: at(nor, i), from: look, mm, view, worth }
}

const angled = [], straight = []
for (const { d, depth } of roomy) {
  const up = anyUp(d)
  for (let s = 14; s <= depth; s += 2) {
    for (let r = 0; r < 360; r += 9) { const c = card({ dir: d, up: turn(up, d, r), depth: s, lens: 30 }); if (c) angled.push(c) }
    const c = card({ dir: d, up, depth: s, lens: 0 }); if (c) straight.push(c)
  }
}
// Last check with the game's own rule: no pose with the straight lens may pass an angled card
const beatable = (c) => open.some(({ d, depth }) => {
  for (let s = 0; s <= depth; s += 2) if (judge(field, P, { dir: d, up: anyUp(d), depth: s, lens: 0 }, c).ok) return true
})

const picked = []
const pick = (list, ok = () => true) => {
  const used = (k) => picked.filter((p) => p.view[0].l.kind === k).length
  const gap = (c) => Math.min(60, ...picked.map((p) => far(p.at, c.at)))
  const ranked = list.filter((c) => gap(c) > 18 && ok(c)).map((c) => [c.worth - 9 * used(c.view[0].l.kind) + 0.25 * gap(c), c]).sort((a, b) => b[0] - a[0])
  const found = ranked.find(([, c]) => !c.pose.lens || !beatable(c))?.[1]
  if (!found) throw Error(`no card left for ${name}`)
  picked.push(found)
  return found
}
const rolled = (c, deg, depth = c.pose.depth) => ({ ...c.pose, up: turn(c.pose.up, c.pose.dir, deg), depth })
if (lessons) {
  // Roll only: the same rod, turned away. Every roll on the way must show wall, not a lens pressed against it
  const clear = (c, depth) => Array.from({ length: 24 }, (_, k) => travel(field, tipOf(P, rolled(c, k * 15, depth)), lookOf(rolled(c, k * 15)), 0, 60)).every((mm) => mm > 13)
  const one = pick(angled, (c) => clear(c) && c.view[0].size > 0.19)
  Object.assign(one, { lesson: 'roll', start: rolled(one, 130) })
  const two = pick(angled, (c) => c.pose.depth > 48 && clear(c, c.pose.depth - 26))
  Object.assign(two, { lesson: 'slide', start: rolled(two, -80, two.pose.depth - 26) })
  Object.assign(pick(angled, (c) => angle(c.pose.dir, two.pose.dir) > 12 && angle(c.pose.dir, two.pose.dir) < 24), { lesson: 'swing' })
  Object.assign(pick(straight), { lesson: 'straight' })
}
while (picked.length < wanted - 1) pick(angled, (c) => c.pose.depth >= 36) // deep enough that the neck is out of the picture
{
  const goal = lodgers.reduce((a, b) => (far(a.at, finale.goal) < far(b.at, finale.goal) ? a : b)), eye = add(goal.at, goal.normal, 2), away = sub(goal.at, P), found = []
  for (const { d: near } of roomy) for (let k = 0; k < 24; k++) {
    // for any direction there is one depth at which the 30-degree lens looks straight at the goal
    const d = turn(near, turn(anyUp(near), near, k * 137.5), 1.25 * Math.sqrt(k / 24)), along = dot(away, d), h = Math.hypot(...add(away, d, -along)), s = along - h / Math.tan(Math.PI / 6), mm = 2 * h
    if (mm < 24 || mm > 58 || s < 36 || maxDepth(field, P, d) < LEAN) continue
    tried++
    const tip = add(P, d, s), w = unit(sub(goal.at, tip)), side = anyUp(d)
    if (!sees(eye, tip) || [0, 60, 120, 180, 240, 300].some((a) => maxDepth(field, P, turn(d, turn(side, d, a), 3)) < s + 2)) continue
    if (lodgers.some((l) => { const v = sub(add(l.at, l.normal, 2), tip), m = Math.hypot(...v); return m < 17 && angle(w, unit(v)) < VIEW + 14 })) continue
    const pose = { dir: d, up: unit(add(w, d, -dot(w, d))), depth: s, lens: 30 }, view = inView(pose, VIEW)
    if (view[0]?.l !== goal) continue // the mouth of the pocket is the other landmark
    found.push({ pose, at: goal.at, normal: goal.normal, from: w, mm, view, title: finale.title, caption: finale.caption, worth: 4 * Math.min(4, view.length) - 0.3 * angle(goal.normal, w.map((v) => -v)) - 0.2 * Math.abs(mm - 44) })
  }
  found.sort((a, b) => b.worth - a.worth)
  const best = found.find((c) => !beatable(c))
  if (!best) throw Error(`no finale for ${name}: ${found.length} poses see it, a straight lens can match them all`)
  // near the mouth: a deep rod could not swing there, so the card starts with it already pulled out
  if (best.pose.depth < LEAN) best.start = { dir: room.inward, up: anyUp(room.inward), depth: best.pose.depth, lens: 30 }
  picked.push(best)
}

const tidy = (v) => (typeof v === 'number' ? +v.toFixed(4) : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v)
const level = { reach: Math.ceil(Math.max(...open.map((o) => o.depth))), tried, kept: angled.length, lodgers, cards: picked.map(({ view, worth, ...c }) => ({ ...c, sees: view.map((v) => v.l.kind) })) }
writeFileSync(`public/shells/${name}/level.json`, JSON.stringify(tidy(level)) + '\n')
console.log(`${lodgers.length} lodgers, ${tried} poses tried, ${angled.length} angled and ${straight.length} straight kept`)
for (const c of picked) console.log(c.lesson ?? 'card', 'depth', c.pose.depth, 'mm', c.mm.toFixed(0), 'off axis', angle(c.pose.dir, room.inward).toFixed(0), c.view.map((v) => `${v.l.kind}@${v.off.toFixed(0)}/${v.mm.toFixed(0)}`).join(' '))
