// Which share of the inside wall can each lens photograph? Method and thresholds: docs/stop-test.md
//   node pipeline/measure.js public/shells/cat [stepDeg=2] [stepMm=2] [farMm=60] [coverage-out.bin]
import { readFileSync, writeFileSync } from 'node:fs'
import { makeField, travel, maxDepth, ROD_RADIUS } from '../src/rod.js'

const [dir, stepDeg = 2, stepMm = 2, far = 60, dump] = process.argv.slice(2)
const NEAR = 10, CENTRE = 10, SQUARE = 30, LENSES = [0, 30]
const rad = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const shell = JSON.parse(readFileSync(`${dir}/shell.json`))
const raw = readFileSync(`${dir}/clay.i8`)
const field = makeField(shell, new Int8Array(raw.buffer, raw.byteOffset, raw.length))
const P = shell.pivot, inward = shell.neckAxis.map((v) => -v)

// Cavity mesh -> patches: vertex position, normal, area
const glb = readFileSync(`${dir}/cavity.glb`)
const jsonLen = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + jsonLen))
const read = (n) => {
  const a = gltf.accessors[n], v = gltf.bufferViews[a.bufferView], T = { 5125: Uint32Array, 5126: Float32Array }[a.componentType]
  const at = 28 + jsonLen + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), len = a.count * { SCALAR: 1, VEC3: 3 }[a.type]
  return new T(glb.buffer.slice(glb.byteOffset + at, glb.byteOffset + at + len * 4))
}
const prim = gltf.meshes[0].primitives[0]
const pos = read(prim.attributes.POSITION), nor = read(prim.attributes.NORMAL), isWall = read(prim.attributes._WALL), idx = read(prim.indices)
const area = new Float64Array(isWall.length)
for (let f = 0; f < idx.length; f += 3) {
  const [a, b, c] = [idx[f] * 3, idx[f + 1] * 3, idx[f + 2] * 3]
  const u = [0, 1, 2].map((i) => pos[b + i] - pos[a + i]), v = [0, 1, 2].map((i) => pos[c + i] - pos[a + i])
  const s = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 6
  area[idx[f]] += s; area[idx[f + 1]] += s; area[idx[f + 2]] += s
}

// Rod directions over the half sphere below the mouth, evenly spread
const total = Math.round(4 * Math.PI / (stepDeg * rad) ** 2), dirs = []
for (let i = 0; i < total; i++) {
  const y = 1 - (2 * i + 1) / total, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5))
  const d = [r * Math.cos(a), y, r * Math.sin(a)]
  if (dot(d, inward) > 0) dirs.push(d)
}
const open = dirs.map((d) => ({ d, depth: maxDepth(field, P, d) })).filter((o) => o.depth > 0)
// Keep only directions that can be swung to from the one nearest the neck axis, tip at the pivot
const seen = new Set(), queue = [open.reduce((a, b) => (dot(a.d, inward) > dot(b.d, inward) ? a : b))]
seen.add(queue[0])
const linked = Math.cos(1.8 * stepDeg * rad)
while (queue.length) {
  const a = queue.pop()
  for (const b of open) if (!seen.has(b) && dot(a.d, b.d) > linked) { seen.add(b); queue.push(b) }
}
const tips = []
for (const { d, depth } of seen) for (let s = 0; s <= depth; s += +stepMm) tips.push([P[0] + d[0] * s, P[1] + d[1] * s, P[2] + d[2] * s, ...d])

const hits = LENSES.map(() => new Uint8Array(area.length))
const cosSquare = Math.cos(SQUARE * rad)
// off-axis angle of the patch must be within CENTRE of the lens angle; free roll does the rest
const band = LENSES.map((l) => [Math.cos((l + CENTRE) * rad), Math.cos(Math.max(0, l - CENTRE) * rad)])
for (let p = 0; p < area.length; p++) {
  if (!isWall[p]) continue
  const n = [nor[p * 3], nor[p * 3 + 1], nor[p * 3 + 2]]
  const q = [pos[p * 3] + n[0] * 0.5, pos[p * 3 + 1] + n[1] * 0.5, pos[p * 3 + 2] + n[2] * 0.5] // just off the clay
  let left = LENSES.length
  for (let i = 0; i < tips.length && left; i++) {
    const t = tips[i], x = t[0] - q[0], y = t[1] - q[1], z = t[2] - q[2], len = Math.sqrt(x * x + y * y + z * z)
    if (len < NEAR || len > far || x * n[0] + y * n[1] + z * n[2] < cosSquare * len) continue
    const off = -(x * t[3] + y * t[4] + z * t[5]) / len
    const l = band.findIndex(([lo, hi], k) => !hits[k][p] && off >= lo && off <= hi)
    if (l < 0 || travel(field, q, [x / len, y / len, z / len], 0, len) < len) continue
    hits[l][p] = 1; left--
  }
}

const wall = area.reduce((s, a, p) => s + (isWall[p] ? a : 0), 0)
const share = (test) => +(100 * area.reduce((s, a, p) => s + (isWall[p] && test(p) ? a : 0), 0) / wall).toFixed(1)
const [h0, h30] = hits
const tilt = new Float64Array(36), u = [inward[1], -inward[0], 0], ul = Math.hypot(...u), e = u.map((v) => v / ul)
const g = [inward[1] * e[2] - inward[2] * e[1], inward[2] * e[0] - inward[0] * e[2], inward[0] * e[1] - inward[1] * e[0]]
for (const { d } of seen) {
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
  insideWallMm2: Math.round(wall), patches: isWall.reduce((s, v) => s + v, 0), directions: seen.size, openDirections: open.length, poses: tips.length,
  axisDepthMm: +axisDepth.toFixed(1), deepestMm: +Math.max(...[...seen].map((o) => o.depth)).toFixed(1), holeMm: width,
  tiltDeg: [Math.min(...tilt), Math.max(...tilt)].map((t) => +t.toFixed(1)), tiltShareOver15: +tiltShare.toFixed(2),
  straight, angled, only30, onlyStraight: share((p) => h0[p] && !h30[p]), neither: share((p) => !h0[p] && !h30[p]),
  oneBody, neck, lens: only30 >= 15, PASS: oneBody && neck && only30 >= 15,
}))
