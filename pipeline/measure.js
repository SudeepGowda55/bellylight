// Which share of the inside wall can each lens photograph? Method and thresholds: docs/stop-test.md
//   node pipeline/measure.js shells/cat [stepDeg=2] [stepMm=2] [farMm=60] [every=1] [coverage-out.bin]
// `every` = 4 checks one patch in four, for the fine rerun
import { writeFileSync } from 'node:fs'
import { travel, maxDepth, ROD_RADIUS } from '../src/rod.js'
import { load, directions, rad, dot } from './load.js'

const [dir, stepDeg = 2, stepMm = 2, far = 60, every = 1, dump] = process.argv.slice(2)
const NEAR = 10, CENTRE = 10, SQUARE = 30, LENSES = [0, 30]
const room = load(dir), { shell, field, P, inward, pos, nor, isWall, area } = room
const { open, seen } = directions(room, stepDeg)
const poses = []
for (const { d, depth } of seen) for (let s = 0; s <= depth; s += +stepMm) poses.push(P[0] + d[0] * s, P[1] + d[1] * s, P[2] + d[2] * s, ...d)
const tips = new Float64Array(poses)

const hits = LENSES.map(() => new Uint8Array(area.length))
const cosSquare = Math.cos(SQUARE * rad)
// off-axis angle of the patch must be within CENTRE of the lens angle; free roll does the rest
const band = LENSES.map((l) => [Math.cos((l + CENTRE) * rad), Math.cos(Math.max(0, l - CENTRE) * rad)])
for (let p = 0; p < area.length; p++) {
  if (!isWall[p] || p % every) continue
  const n = [nor[p * 3], nor[p * 3 + 1], nor[p * 3 + 2]]
  const q = [pos[p * 3] + n[0] * 0.5, pos[p * 3 + 1] + n[1] * 0.5, pos[p * 3 + 2] + n[2] * 0.5] // just off the clay
  let left = LENSES.length
  for (let i = 0; i < tips.length && left; i += 6) {
    const x = tips[i] - q[0], y = tips[i + 1] - q[1], z = tips[i + 2] - q[2], len = Math.sqrt(x * x + y * y + z * z)
    if (len < NEAR || len > far || x * n[0] + y * n[1] + z * n[2] < cosSquare * len) continue
    const off = -(x * tips[i + 3] + y * tips[i + 4] + z * tips[i + 5]) / len
    let l = -1
    for (let k = 0; k < band.length; k++) if (!hits[k][p] && off >= band[k][0] && off <= band[k][1]) l = k
    if (l < 0 || travel(field, q, [x / len, y / len, z / len], 0, len) < len) continue
    hits[l][p] = 1; left--
  }
}

const wall = area.reduce((s, a, p) => s + (isWall[p] && !(p % every) ? a : 0), 0)
const share = (test) => +(100 * area.reduce((s, a, p) => s + (isWall[p] && !(p % every) && test(p) ? a : 0), 0) / wall).toFixed(1)
const [h0, h30] = hits
const tilt = new Float64Array(36), u = [inward[1], -inward[0], 0], ul = Math.hypot(...u), e = u.map((v) => v / ul)
const g = [inward[1] * e[2] - inward[2] * e[1], inward[2] * e[0] - inward[0] * e[2], inward[0] * e[1] - inward[1] * e[0]]
for (const { d, depth } of seen) {
  if (depth < 40) continue // a tip still in the mouth is not a tilt
  const s = Math.floor((Math.atan2(dot(d, g), dot(d, e)) / (2 * Math.PI) + 0.5) * 36) % 36
  tilt[s] = Math.max(tilt[s], Math.acos(Math.min(1, dot(d, inward))) / rad)
}
const straight = share((p) => h0[p]), angled = share((p) => h30[p]), only30 = share((p) => h30[p] && !h0[p])
const axisDepth = maxDepth(field, P, inward), width = 2 * shell.hole.radiusMm, tiltShare = tilt.filter((t) => t >= 15).length / 36
const oneBody = shell.parts.body === 'joined' && shell.parts.head === 'joined'
const neck = width >= 4 * ROD_RADIUS && axisDepth >= 40 && tiltShare >= 0.5
if (dump) writeFileSync(dump, Uint8Array.from(area, (_, p) => (isWall[p] ? 4 : 0) + h0[p] + 2 * h30[p]))
console.log(JSON.stringify({
  shell: shell.name, wallMm: shell.wallMm, stepDeg: +stepDeg, stepMm: +stepMm, farMm: +far,
  insideWallMm2: Math.round(area.reduce((s, a, p) => s + a * isWall[p], 0)), patches: isWall.reduce((s, v, p) => s + (p % every ? 0 : v), 0), directions: seen.size, openDirections: open.length, poses: tips.length / 6,
  axisDepthMm: +axisDepth.toFixed(1), deepestMm: +Math.max(...[...seen].map((o) => o.depth)).toFixed(1), holeMm: width,
  tiltDeg: [Math.min(...tilt), Math.max(...tilt)].map((t) => +t.toFixed(1)), tiltShareOver15: +tiltShare.toFixed(2),
  straight, angled, only30, onlyStraight: share((p) => h0[p] && !h30[p]), neither: share((p) => !h0[p] && !h30[p]),
  oneBody, neck, lens: only30 >= 15, PASS: oneBody && neck && only30 >= 15,
}))
