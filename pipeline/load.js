// Read a hollowed shell and work out every direction the rod can really point. Shared by measure.js and cards.js
import { readFileSync } from 'node:fs'
import { makeField, maxDepth } from '../src/rod.js'

export const rad = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export function load(dir) {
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
  return { shell, field, P, inward, pos, nor, isWall, idx, area }
}

/** Directions over the half sphere below the mouth that can be swung to from the neck axis, with their depth limit. */
export function directions({ field, P, inward }, stepDeg) {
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
  return { open, seen }
}
