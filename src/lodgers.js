// Small things living in the walls. Each is built lying on a flat wall (y is up, off the wall), in millimetres.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const c = (hex) => { const v = parseInt(hex, 16); return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] }
const V = (x, y, z) => new THREE.Vector3(x, y, z)

/** A piece with a colour, or a colour per point, and how shiny it is (above 0.95 is beetle shell). */
function piece(geo, colour, shine, place = {}) {
  const { at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] } = place
  let g = geo.index ? geo.toNonIndexed() : geo
  g.deleteAttribute('uv')
  const pos = g.attributes.position, paint = new Float32Array(pos.count * 4), flat = Array.isArray(colour) ? colour : null
  for (let i = 0; i < pos.count; i++) paint.set([...(flat ?? colour(pos.getX(i), pos.getY(i), pos.getZ(i))), shine], i * 4)
  g.setAttribute('paint', new THREE.BufferAttribute(paint, 4))
  return g.applyMatrix4(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), V(...size)))
}
const ball = (r, a = 18, b = 12) => new THREE.SphereGeometry(r, a, b)
const tube = (points, r, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), n, r, 7)

const BUILD = {
  beetle: () => [
    piece(ball(1, 28, 18), (x, y, z) => (Math.abs(x) < 0.05 && z < 0.35 ? [0.01, 0.06, 0.05] : [0.03, 0.62, 0.32]), 0.98, { at: [0, 1.6, -0.8], size: [3.7, 2.9, 5] }),
    piece(ball(1), [0.04, 0.4, 0.3], 0.98, { at: [0, 1.7, 3.9], size: [2.9, 2, 1.9] }),
    piece(ball(1), [0.02, 0.1, 0.1], 0.7, { at: [0, 1.4, 5.7], size: [1.6, 1.2, 1.3] }),
    ...[-1, 1].flatMap((s) => [
      ...[[3.2, 5.6], [0.3, 0.2], [-2.4, -5]].map(([z, e]) => piece(tube([[s * 2, 1, z], [s * 5, 2, (z + e) / 2], [s * 6.6, 0.1, e]], 0.36, 10), [0.03, 0.08, 0.09], 0.6)),
      piece(tube([[s * 0.7, 1.7, 6.6], [s * 1.8, 2.4, 8], [s * 3.3, 1.8, 8.8]], 0.2, 10), [0.03, 0.08, 0.09], 0.5),
    ]),
  ],
  moth: () => {
    const wing = (w, l) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(w * 0.3, l * 0.9, w * 0.9, l * 1.15, w, l * 0.8); s.bezierCurveTo(w * 1.05, l * 0.3, w * 0.5, -l * 0.15, 0, -1); return new THREE.ShapeGeometry(s, 14) }
    const dust = (cx, cy) => (x, y) => { const d = Math.hypot(x - cx, y - cy); return d < 0.75 ? [0.1, 0.03, 0.2] : d < 1.5 ? [0.98, 0.45, 0.62] : [0.93, 0.88, 1] }
    return [
      ...[-1, 1].flatMap((s) => [
        piece(wing(7.6, 5), dust(5, 3), 0.12, { at: [s * 0.6, 1.5, 0.4], turn: [Math.PI / 2, 0, 0], size: [s, 1, 1] }),
        piece(wing(5.2, 4), dust(3.4, 2), 0.12, { at: [s * 0.6, 1.1, -0.6], turn: [Math.PI / 2, 0, 0], size: [s, -1, 1] }),
        piece(tube([[s * 0.4, 1.8, 3.4], [s * 1.6, 2.3, 5], [s * 3.2, 2, 5.8]], 0.16, 8), [0.75, 0.6, 0.85], 0.2),
      ]),
      piece(ball(1), (x, y, z) => (Math.sin(z * 14) > 0.2 ? [0.62, 0.42, 0.75] : [0.95, 0.88, 1]), 0.15, { at: [0, 1.7, 0], size: [1.15, 1.15, 4] }),
    ]
  },
  snail: () => {
    const TURNS = 3.1, U = 110, R = 12, p = [], q = [], at = (u) => { const a = u * TURNS * 2 * Math.PI, k = Math.exp(-0.21 * a); return { a, k, x: Math.cos(a) * 3.7 * k, z: Math.sin(a) * 3.7 * k, y: 1.9 + 3.6 * (1 - k) } }
    const g = new THREE.BufferGeometry()
    for (let i = 0; i <= U; i++) for (let j = 0; j <= R; j++) {
      const { a, k, x, z, y } = at(i / U), b = (j / R) * 2 * Math.PI, r = 2.35 * k
      p.push(x + Math.cos(a) * Math.cos(b) * r, y + Math.sin(b) * r, z + Math.sin(a) * Math.cos(b) * r)
      if (i < U && j < R) { const n = i * (R + 1) + j; q.push(n, n + 1, n + R + 1, n + 1, n + R + 2, n + R + 1) }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(q); g.computeVertexNormals()
    const pale = [1, 0.9, 0.82], dark = [0.86, 0.24, 0.42]
    return [piece(g, (x, y, z) => (Math.sin(Math.atan2(z, x) * 11) > 0.35 ? dark : pale), 0.55)]
  },
  pod: () => {
    const hull = new THREE.SphereGeometry(1, 26, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
    return [
      piece(hull, (x, y) => (y > -0.12 ? [0.98, 0.93, 0.6] : [0.3, 0.55, 0.12]), 0.25, { at: [0, 2.7, 0], size: [3.2, 2.7, 7.8] }),
      piece(new THREE.CircleGeometry(1, 26), [0.96, 0.9, 0.62], 0.1, { at: [0, 1.7, 0], turn: [-Math.PI / 2, 0, 0], size: [2.8, 7.1, 1] }),
      ...[-4.6, -2.3, 0, 2.3, 4.6].map((z) => piece(ball(1.25), [0.16, 0.05, 0.32], 0.8, { at: [0, 2.6, z], size: [1.15 - Math.abs(z) * 0.06, 1, 1] })),
      piece(tube([[0, 2.4, 7.4], [0.6, 2.8, 8.8], [1.8, 2.6, 9.8]], 0.4, 8), [0.3, 0.5, 0.12], 0.2),
    ]
  },
  spiral: () => {
    const pts = Array.from({ length: 60 }, (_, i) => { const a = i * 0.27, r = 0.5 + a * 0.39; return [Math.cos(a) * r, 0.55, Math.sin(a) * r] })
    return [piece(tube(pts, 0.95, 150), [1, 0.93, 0.8], 0.12)]
  },
  turquoise: () => [piece(new THREE.TorusGeometry(2.9, 1.65, 14, 30), [0.02, 0.72, 0.72], 0.75, { at: [0, 1.1, 0], turn: [Math.PI / 2, 0, 0] })],
  coral: () => [piece(new THREE.TorusGeometry(2.9, 1.65, 14, 30), [1, 0.24, 0.30], 0.7, { at: [0, 1.1, 0], turn: [Math.PI / 2, 0, 0] })],
  string: () => {
    const on = (k) => [-6.6 + k * 2.2, 1.3, 2.4 * Math.sin(k * 0.95)]
    return [piece(tube([[-8.4, 0.3, -1.6], ...[0, 1, 2, 3, 4, 5, 6].map(on), [8.6, 0.3, 1]], 0.3, 40), [0.95, 0.9, 0.8], 0.1),
      ...[0, 1, 2, 3, 4, 5, 6].map((k) => piece(ball(1.35, 14, 10), k % 3 === 1 ? [1, 0.95, 0.88] : [0.06, 0.16, 0.86], 0.85, { at: on(k) }))]
  },
  seeds: () => [[-2.2, 0.6, 0.4], [1.5, 2.4, 2], [2.3, -1.9, 1], [-1.2, -3.2, 3]].map(([x, z, r]) =>
    piece(ball(1), (a) => (a > 0.42 ? [0.03, 0.02, 0.04] : [0.95, 0.05, 0.06]), 0.9, { at: [x, 1.4, z], turn: [0, r, 0], size: [2.35, 1.7, 1.85] })),
  thumb: () => [
    ...[0, 1, 2, 3, 4, 5].map((k) => { const a = (k * Math.PI) / 3; return piece(ball(1), [1, 0.62, 0.78], 0.15, { at: [Math.cos(a) * 3.7, 0.5, Math.sin(a) * 3.7], turn: [0, -a, 0], size: [2.7, 1.3, 1.75] }) }),
    piece(ball(1), [1, 0.93, 0.8], 0.15, { at: [0, 0.8, 0], size: [2.1, 1.5, 2.1] }),
  ],
}

/** All lodgers of one animal in a single mesh. */
export function buildLodgers(list, material) {
  const models = {}
  const all = list.map(({ kind, at, normal, spin }) => {
    models[kind] ??= mergeGeometries(BUILD[kind]())
    const stand = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(...normal))
    const about = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), (spin * Math.PI) / 180)
    return models[kind].clone().applyMatrix4(new THREE.Matrix4().compose(V(...at), stand.multiply(about), V(1, 1, 1)))
  })
  return new THREE.Mesh(mergeGeometries(all), material)
}
