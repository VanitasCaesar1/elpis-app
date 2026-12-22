import * as THREE from 'three'
import song from './song.json'

export const BEAT = song.beat, LENGTH = song.beat * song.beats
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const lerp = (a, b, x) => a + (b - a) * x
export const part = (t, a, b) => clamp((t - a) / (b - a))
export const inOut = x => x * x * x * (x * (6 * x - 15) + 10)
export const soft = x => x * x * (3 - 2 * x)
export const out = x => 1 - (1 - x) ** 3
export const out5 = x => 1 - (1 - x) ** 5
export const inn = x => x * x * x
/** Away at once and a long glide in: most of the way in the first third. */
export const whip = x => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.32 ? 0.62 * (x / 0.32) ** 2.4 : 1 - 0.38 * (1 - (x - 0.32) / 0.68) ** 3.4)
/** A real spring let go at `from`, landing on 1. */
export function spring(t, from, sec = 0.5, bounce = 0.1) {
  const x = t - from
  if (x <= 0) return 0
  const w = (2 * Math.PI) / sec, z = 1 - bounce
  if (z >= 1) return 1 - Math.exp(-w * x) * (1 + w * x)
  const d = w * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * w * x) * (Math.cos(d * x) + ((z * w) / d) * Math.sin(d * x))
}
export function rand(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
/** The site's loops come round every `loop` seconds: what sways, sways a whole number of times in that. 0 in the film, where nothing repeats. */
export const tempo = { loop: 0 }
export const w = f => (tempo.loop ? (Math.max(1, Math.round((f * tempo.loop) / (2 * Math.PI))) * 2 * Math.PI) / tempo.loop : f)
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** From `from`, move after move, each one [when, how long, what it changes to, ease]; they overlap and add up, so nothing ever stops dead between two of them. */
export function path(from, moves) {
  const keys = Object.keys(from)
  let last = from
  const deltas = moves.map(([at, sec, to, ease = inOut]) => {
    const full = { ...last, ...to }, d = keys.map(k => full[k] - last[k])
    last = full
    return { at, sec, d, ease }
  })
  return t => {
    const r = keys.map(k => from[k])
    for (const m of deltas) { if (t <= m.at) continue; const e = m.ease(part(t, m.at, m.at + m.sec)); for (let i = 0; i < keys.length; i++) r[i] += m.d[i] * e }
    return Object.fromEntries(keys.map((k, i) => [k, r[i]]))
  }
}
/** A smooth line through points in time: [[t, {..}], ...], its speed carried through every point. With `tame` it never swings past them. */
export function curve(points, tame = false) {
  const keys = Object.keys(points[0][1]), full = []
  let last = points[0][1]
  for (const [t, v] of points) { last = { ...last, ...v }; full.push([t, keys.map(k => last[k])]) }
  const n = full.length, slope = full.map(([t, v], i) => {
    const a = full[Math.max(0, i - 1)], b = full[Math.min(n - 1, i + 1)]
    return v.map((x, k) => {
      if (i === 0 || i === n - 1) return (b[1][k] - a[1][k]) / (b[0] - a[0] || 1)
      const h0 = t - a[0], h1 = b[0] - t, d0 = (x - a[1][k]) / h0, d1 = (b[1][k] - x) / h1
      const m = (d0 * h1 + d1 * h0) / (h0 + h1)
      if (!tame) return m
      return d0 * d1 <= 0 ? 0 : Math.sign(m) * Math.min(Math.abs(m), 2.6 * Math.min(Math.abs(d0), Math.abs(d1)))
    })
  })
  return t => {
    let i = 0
    while (i < n - 2 && t > full[i + 1][0]) i++
    const [t0, a] = full[i], [t1, b] = full[i + 1], h = t1 - t0, x = clamp((t - t0) / h), x2 = x * x, x3 = x2 * x
    return Object.fromEntries(keys.map((k, j) => [k, (2 * x3 - 3 * x2 + 1) * a[j] + (x3 - 2 * x2 + x) * h * slope[i][j] + (3 * x2 - 2 * x3) * b[j] + (x3 - x2) * h * slope[i + 1][j]]))
  }
}
/** An eye that circles a point: az round, el up (degrees), d away. */
export function orbit({ x = 0, y = 0, z = 0, az, el, d }) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180
  return V(x + d * Math.cos(e) * Math.sin(a), y + d * Math.sin(e), z + d * Math.cos(e) * Math.cos(a))
}
export const deg = x => (x * Math.PI) / 180
const UP = new THREE.Vector3(0, 1, 0)
/** The eye for { x, y, z, az, el, d, dx, dy }: dx and dy slide the picture right and up without turning it. */
export function aimed(e) {
  const at = V(e.x, e.y, e.z), eye = orbit(e), f = at.clone().sub(eye).normalize(), right = V().crossVectors(f, UP).normalize(), up = V().crossVectors(right, f)
  const off = right.clone().multiplyScalar(-(e.dx ?? 0)).addScaledVector(up, -(e.dy ?? 0))
  return { eye: eye.add(off), at: at.add(off), right, up, f, roll: e.roll ?? 0 }
}
/** Where a point is in the picture, from -1 to 1 each way, and how far off. */
export function seenAt({ eye, at, fov, roll = 0 }, point, aspect = 16 / 9) {
  const f = at.clone().sub(eye).normalize(), r = V().crossVectors(f, UP).normalize(), u = V().crossVectors(r, f), v = point.clone().sub(eye), d = v.dot(f), h = d * Math.tan(deg(fov / 2)), x = v.dot(r), y = v.dot(u), c = Math.cos(roll), s = Math.sin(roll)
  return { x: (x * c + y * s) / (h * aspect), y: (y * c - x * s) / h, d }
}
/** Holds something still in front of the eye: x and y in units at that depth. With `sharp` it moves to that depth instead, looking just as big and in the same place, so the lens has it in focus. */
export function hang(o, c, x, y, depth, tilt = 0, sharp = 0) {
  const k = sharp ? sharp / depth : 1
  x *= k; y *= k; depth *= k
  if (sharp) o.scale.setScalar(k)
  const m = new THREE.Matrix4().makeBasis(c.right, c.up, c.f.clone().negate())
  o.quaternion.setFromRotationMatrix(m)
  if (tilt) o.rotateY(tilt)
  o.position.copy(c.eye).addScaledVector(c.f, depth).addScaledVector(c.right, x).addScaledVector(c.up, y)
}
