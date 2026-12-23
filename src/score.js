// Where the lens is, what it looks at, and whether a photo matches its card.
// The card finder and the game both import this, so they judge by the same rule.
import { travel } from './rod.js'

const RAD = Math.PI / 180
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
export const sub = (a, b) => add(a, b, -1)
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l] }
export const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / RAD
export const turn = (v, axis, deg) => { // Rodrigues
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD)
  return add(add(add([0, 0, 0], v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c))
}

/** Any unit vector square to d, always the same one for the same d. */
export const anyUp = (d) => unit(cross(cross(d, Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [0, 0, 1]), d))

// A pose is { dir, up, depth, lens }: the rod points along dir, its lens leans `lens` degrees off it towards up.
export const tipOf = (pivot, pose) => add(pivot, pose.dir, pose.depth)
export const lookOf = ({ dir, up, lens }) => add(add([0, 0, 0], dir, Math.cos(lens * RAD)), up, Math.sin(lens * RAD))
export const headUpOf = ({ dir, up, lens }) => add(add([0, 0, 0], up, Math.cos(lens * RAD)), dir, -Math.sin(lens * RAD))

export const LIMITS = { centre: 8, angle: 14, near: 0.82, far: 1.22 }

/**
 * Compare a pose with a card { at, normal, from: unit vector lens to target, mm: distance }.
 * Each error is 0 when perfect and 1 at the limit. `off` names the worst one.
 */
export function judge(field, pivot, pose, card) {
  const tip = tipOf(pivot, pose), to = sub(card.at, tip), mm = Math.hypot(...to), w = unit(to)
  const ratio = mm / card.mm
  const errors = {
    centre: angle(lookOf(pose), w) / LIMITS.centre,
    angle: angle(w, card.from) / LIMITS.angle,
    distance: ratio < 1 ? (1 - ratio) / (1 - LIMITS.near) : (ratio - 1) / (LIMITS.far - 1),
  }
  const eye = add(card.at, card.normal, 0.8), back = sub(tip, eye), reach = Math.hypot(...back)
  const clear = travel(field, eye, unit(back), 0, reach) >= reach
  const off = Object.keys(errors).reduce((a, b) => (errors[a] >= errors[b] ? a : b))
  return { ok: clear && errors[off] <= 1, clear, errors, off, tooClose: ratio < 1 }
}
