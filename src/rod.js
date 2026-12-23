// The rod and the clay it cannot pass. Used by the game and by pipeline/measure.js, so both obey the same walls.
// Units are millimetres. The rod always passes through shell.pivot; `dir` points from the pivot into the pot.

export const ROD_RADIUS = 2.5
export const LEAN = 60 // mm of room the rod needs in a direction before it may swing there. Less, and the lens ends up in the neck. A rod that is already shallower may go where it fits

/** Signed distance to clay at a point, positive in free space. Outside the grid is open air. */
export function makeField(shell, i8) {
  const [nx, ny, nz] = shell.grid.dims
  const [ox, oy, oz] = shell.grid.origin
  const { voxelMm: h, mmPerStep: q } = shell.grid
  return (x, y, z) => {
    x = (x - ox) / h; y = (y - oy) / h; z = (z - oz) / h
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 127 * q
    x -= i; y -= j; z -= k
    const a = (i * ny + j) * nz + k, b = a + nz, c = a + ny * nz, d = c + nz
    const lerp = (n) => i8[n] * (1 - z) + i8[n + 1] * z
    return q * ((lerp(a) * (1 - y) + lerp(b) * y) * (1 - x) + (lerp(c) * (1 - y) + lerp(d) * y) * x)
  }
}

/** How far a ball of this radius travels from p along unit d before touching clay, up to max. */
export function travel(field, p, d, radius, max) {
  for (let t = 0; t < max;) {
    const gap = field(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t) - radius
    if (gap < 0) return t
    t += Math.max(gap, 0.25)
  }
  return max
}

/** Deepest the tip can go in this direction, or 0 if the handle outside hits the pot. */
export function maxDepth(field, pivot, dir, handle = 200, max = 250) {
  const back = [-dir[0], -dir[1], -dir[2]]
  return travel(field, pivot, back, ROD_RADIUS, handle) < handle ? 0 : travel(field, pivot, dir, ROD_RADIUS, max)
}
