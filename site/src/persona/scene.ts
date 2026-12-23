// Persona's drawing as pure functions, ported from react-native-tabcn-persona (MIT): how she is in, the
// shapes to paint out. The head is a 3D egg with a pointed chin, turned by yaw, pitch and roll about its
// neck; the neck and shoulders are flat.

import type { EyePose, FacePose } from './faces.ts'

export interface SceneInput {
  /** Where the eyes, head and body each are, -1 to 1, right and down positive. */
  ex: number
  ey: number
  hx: number
  hy: number
  bx: number
  by: number
  blinkL: number
  blinkR: number
  face: FacePose
  /** The expression's pulse, in cycles. */
  phase: number
  /** -1 breathed out to 1 breathed in. */
  breath: number
  /** The idle clock in seconds: floats and sways the head and carries the motes. */
  drift: number
}

export type Pt = readonly [number, number]
/** The corners of a closed curve, which runs through the middles of the sides between them. */
export type Outline = readonly Pt[]
export interface Oval { x: number; y: number; rx: number; ry: number }
/** A dot, or with `hole` a ring. */
export interface Dot { x: number; y: number; r: number; hole?: number }

export const RX = 159
export const RZ = 150
export const UP = 165
export const DOWN = 290
export const CHIN_FORWARD = 50
/** The head turns about a point this far below its middle: the top of the neck. */
const PIVOT = 110
const HEAD_X = 440
const HEAD_Y = 200
const FOCAL = 1500
const EYE_LON = 0.454
const EYE_V = -0.26
const EYE_A = 0.172
const EYE_B = 0.107
/** Where her eyes are at rest, in the drawing's units. */
export const EYE_CENTRE: Pt = [440, 280]
/** Points down each side of the head's outline. */
const SIDE = 44

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

export interface Pose {
  jx: number
  jy: number
  yaw: number
  roll: number
  cosYaw: number
  sinYaw: number
  cosPitch: number
  sinPitch: number
  cosRoll: number
  sinRoll: number
  dx: number
  dy: number
  tilt: number
  pulse: number
}

/** Where the head and body are for this input. */
export function poseOf(i: SceneInput): Pose {
  const { hx, hy, bx, by, face, phase, breath, drift } = i
  const float = Math.sin((drift / 6.4) * Math.PI * 2)
  const sway = Math.sin((drift / 9.7) * Math.PI * 2)
  const turn = phase * Math.PI * 2
  const pulse = face.pulse * (0.62 * Math.sin(turn) + 0.38 * Math.sin(turn * 1.73 + 1))
  const dx = bx * 16
  const dy = by * 10 - float * 2
  // Mid-turn, while the head is ahead of the body, it leans into the turn and the chin dips.
  const turning = hx - bx
  const yaw = hx * 0.52
  const pitch = (hy < 0 ? -hy * 0.36 : -hy * 0.28) + face.nod + pulse * 0.025 - Math.min(1, Math.abs(turning)) * 0.07
  const roll = hx * -0.15 + face.tilt + sway * 0.014 + clamp(turning, -1, 1) * -0.09 + face.shake * Math.sin(turn * 2.3 + 0.4)
  return {
    jx: HEAD_X + dx * 0.6 + hx * 40 + sway * 3,
    jy: HEAD_Y + PIVOT + dy * 0.8 + hy * 18 - breath * 3 - float * 6,
    yaw,
    roll,
    cosYaw: Math.cos(yaw),
    sinYaw: Math.sin(yaw),
    cosPitch: Math.cos(pitch),
    sinPitch: Math.sin(pitch),
    cosRoll: Math.cos(roll),
    sinRoll: Math.sin(roll),
    dx,
    dy,
    tilt: bx * 0.03,
    pulse,
  }
}

/** A point of the head's own space, turned and projected. */
function project(c: Pose, x: number, y: number, z: number): Pt {
  const x1 = x * c.cosYaw + z * c.sinYaw
  const z1 = -x * c.sinYaw + z * c.cosYaw
  const y2 = y * c.cosPitch - z1 * c.sinPitch
  const z2 = y * c.sinPitch + z1 * c.cosPitch
  const x3 = x1 * c.cosRoll - y2 * c.sinRoll
  const y3 = x1 * c.sinRoll + y2 * c.cosRoll
  const s = FOCAL / (FOCAL - z2)
  return [c.jx + x3 * s, c.jy + y3 * s]
}

/** A point on the head by longitude and height `v`: -1 chin, 0 middle, 1 crown. */
function onHead(c: Pose, lon: number, v: number): Pt {
  const r = v >= 0 ? Math.sqrt(1 - v * v) : Math.sqrt(1 - (-v) ** 1.8)
  const y = -(v >= 0 ? UP : DOWN) * v - PIVOT
  const z = RZ * r * Math.cos(lon) + (v < 0 ? CHIN_FORWARD * (-v) ** 1.5 : 0)
  return project(c, RX * r * Math.sin(lon), y, z)
}

/**
 * The head's outline, worked out instead of searched for: on each ring of the egg, the two points
 * where the surface turns away from the eye solve `a sin(lon) + b cos(lon) + k = 0`.
 */
export function headOutline(c: Pose): Pt[] {
  // The eye, seen from the head's own space.
  const cx = -FOCAL * c.cosPitch * c.sinYaw
  const cy = FOCAL * c.sinPitch
  const cz = FOCAL * c.cosPitch * c.cosYaw
  // The ring at `t`: 0 the chin, pi the crown.
  const ring = (t: number) => {
    const v = -Math.cos(t)
    const st = Math.sin(t)
    const low = v < 0
    const r = low ? Math.sqrt(1 - (-v) ** 1.8) : st
    const dr = low ? (0.9 * (-v) ** 0.8 * st) / r : -v
    const y = -(low ? DOWN : UP) * v - PIVOT
    const dy = -(low ? DOWN : UP) * st
    const z = low ? CHIN_FORWARD * (-v) ** 1.5 : 0
    const dz = low ? -1.5 * CHIN_FORWARD * Math.sqrt(-v) * st : 0
    const a = RZ * dy * cx
    const b = RX * (dy * (cz - z) - dz * (cy - y))
    const k = -RX * RZ * (dr * (cy - y) + r * dy)
    return { r, y, z, a, b, k, over: Math.abs(k) / Math.hypot(a, b) }
  }
  // The outline only crosses the rings between these two.
  const edge = (end: number): number => {
    let seen = Math.PI / 2
    let gone = end
    for (let i = 0; i < 16; i++) {
      const t = (seen + gone) / 2
      if (ring(t).over <= 1) seen = t
      else gone = t
    }
    return seen
  }
  const first = edge(0.0001)
  const last = edge(Math.PI - 0.0001)
  const right: Pt[] = []
  const left: Pt[] = []
  for (let i = 0; i <= SIDE; i++) {
    // Closest together at the ends, where the two sides meet and the curve turns fastest.
    const t = first + ((last - first) * (1 - Math.cos((i / SIDE) * Math.PI))) / 2
    const g = ring(t)
    const toward = Math.atan2(g.a, g.b)
    const off = Math.acos(clamp(-g.k / Math.hypot(g.a, g.b), -1, 1))
    const at = (lon: number): Pt => project(c, RX * g.r * Math.sin(lon), g.y, RZ * g.r * Math.cos(lon) + g.z)
    right.push(at(toward + off))
    if (i > 0 && i < SIDE) left.push(at(toward - off))
  }
  return [...right, ...left.reverse()]
}

/** An eye: a pill on the surface. A smile bends it into an arch; the lids cut its top off. */
function pill(c: Pose, side: number, lon: number, v: number, a: number, b: number, e: number, pose: EyePose): Pt[] {
  const out: Pt[] = []
  const flat = clamp(pose.flat, 0, 1)
  const inner = clamp(pose.inner, 0, 1)
  const outer = clamp(pose.outer, 0, 1)
  const smile = clamp(pose.smile, 0, 1.2)
  for (let i = 0; i < 32; i++) {
    const th = (i / 32) * Math.PI * 2
    const cs = Math.cos(th)
    const sn = Math.sin(th)
    const roundX = Math.sign(cs) * Math.abs(cs) ** e
    const roundY = Math.sign(sn) * Math.abs(sn) ** e
    const tx = 0.9
    const ty = -1.24 * cs
    const tl = Math.hypot(tx, ty)
    const band = Math.sign(sn) * Math.sqrt(Math.max(0, 1 - cs ** 4))
    const end = cs * Math.abs(cs) ** 3
    const archX = cs * 0.8 + 0.34 * ((-ty / tl) * band + (tx / tl) * end)
    const archY = 0.62 * (1 - cs * cs) - 0.12 + 0.34 * ((tx / tl) * band + (ty / tl) * end)
    const toNose = (1 - side * cs) / 2
    const lid = Math.max(-0.82, 1 - 2 * (flat + inner * toNose + outer * (1 - toNose)))
    const x = roundX + (archX - roundX) * smile
    const y = Math.min(roundY + (archY - roundY) * smile, lid)
    out.push(onHead(c, lon + a * x, v + b * y))
  }
  return out
}

/** The soft oval of light round an eye. */
function bloom(pts: Outline): Oval {
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  // An eye squashed against the head's edge keeps its light tight, so none spills past it.
  const squash = clamp((x1 - x0) / 52, 0.2, 1)
  const rx = (((x1 - x0) / 2) * 1.12 + 16 * squash) * 1.044
  const ry = (((y1 - y0) / 2) * 1.12 + 16) * 1.044
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx, ry }
}

export interface HeadScene {
  /** The light behind her. */
  aura: Oval
  head: Outline
  /** The light her eyes throw on her face. */
  face: Outline
  blooms: readonly Oval[]
  eyes: readonly Outline[]
  /** The dots of her halo: those behind her head, and those before it. */
  behind: readonly Dot[]
  before: readonly Dot[]
  glow: number
}

export function headScene(i: SceneInput, c: Pose): HeadScene {
  const { ex, ey, hx, hy, face, phase } = i
  const outline = headOutline(c)
  const turn = phase * Math.PI * 2

  const behind: Dot[] = []
  const before: Dot[] = []
  if (face.orbit > 0.01 || face.ping > 0.01) {
    const xs = outline.map(p => p[0])
    const ys = outline.map(p => p[1])
    const minY = Math.min(...ys)
    const headW = Math.max(...xs) - Math.min(...xs)
    const headH = Math.max(...ys) - minY
    const headCx = Math.min(...xs) + headW / 2
    // Loading: three dots on a tilted halo round the crown; the near half passes in front.
    if (face.orbit > 0.01) {
      const rx = (headW / 2) * 1.45
      for (let k = 0; k < 3; k++) {
        const a = turn + (k * Math.PI * 2) / 3
        const lx = rx * Math.cos(a)
        const ly = rx * 0.3 * Math.sin(a)
        const near = Math.sin(a)
        const r = 15 * face.orbit * (1 + 0.28 * near)
        if (r < 0.3) continue
        const list = near >= 0 ? before : behind
        list.push({ x: headCx + lx * c.cosRoll - ly * c.sinRoll, y: minY + headH * 0.2 + lx * c.sinRoll + ly * c.cosRoll, r })
      }
    }
    // Notify: a dot beside the head with a ripple spreading from it.
    if (face.ping > 0.01) {
      const x = headCx + headW * 0.62
      const y = minY + headH * 0.14
      const r = 11 * face.ping * (1 + 0.08 * Math.sin(turn * 2))
      before.push({ x, y, r })
      const f = phase - Math.floor(phase)
      const ring = r + 4 + 46 * f
      const width = 5 * (1 - f) * face.ping
      if (width > 0.3) before.push({ x, y, r: ring, hole: ring - width })
    }
  }

  // The eyes slide ahead of the head.
  const chase = face.orbit * Math.cos(turn)
  const lead = clamp((ex - hx) * 0.8 + face.lookX * 0.14 + chase * 0.18, -0.26, 0.26)
  const eyeV = EYE_V - clamp((ey - hy) * 0.16 + face.lookY * 0.08 - face.orbit * Math.sin(turn) * 0.04, -0.16, 0.16)
  const swell = 1 + 0.05 * c.pulse
  const eye = (side: number, closed: number, pose: EyePose): Pt[] => {
    const blink = Math.max(closed, face.shut)
    const size = Math.max(0.3, pose.size) * swell
    const wide = EYE_A * size * (1 + 0.22 * blink)
    const tall = EYE_B * size * clamp(pose.open, 0.1, 1.6) * (1 - 0.8 * blink)
    const limb = Math.PI / 2 - 0.1 - wide
    const lon = clamp(side * EYE_LON + lead, -limb - c.yaw, limb - c.yaw)
    return pill(c, side, lon, eyeV, wide, tall, 1 - 0.3 * blink, pose)
  }
  const left = eye(-1, i.blinkL, face.left)
  const right = eye(1, i.blinkR, face.right)

  // The light the eyes throw on the face stops at the head's edge.
  const facing = Math.PI / 2 - 0.16
  const lit = Array.from({ length: 20 }, (_, s): Pt => {
    const th = (s / 20) * Math.PI * 2
    return onHead(c, clamp(lead + 0.98 * Math.cos(th), -facing - c.yaw, facing - c.yaw), eyeV + 0.02 + 0.34 * Math.sin(th))
  })

  const [x, y] = onHead(c, 0, -0.5)
  return {
    aura: { x, y, rx: 348, ry: 328 },
    head: outline,
    face: lit,
    blooms: [bloom(left), bloom(right)],
    eyes: [left, right],
    behind,
    before,
    glow: clamp(face.glow + 0.4 * c.pulse, 0, 1),
  }
}

/** A polygon moved `d` inward, so a stroke `2d` wide lies just inside it. */
function inset(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length
  let area = 0
  const normals: Pt[] = pts.map((p, i) => {
    const q = pts[(i + 1) % n]!
    area += p[0] * q[1] - q[0] * p[1]
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    return [-(q[1] - p[1]) / len, (q[0] - p[0]) / len]
  })
  const sign = area > 0 ? 1 : -1
  return pts.map((p, i): Pt => {
    const a = normals[(i + n - 1) % n]!
    const b = normals[i]!
    const k = (sign * d) / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1])
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]
  })
}

/** How far inside the body's edge its light runs: half the widest stroke, so none spills out. */
const EDGE = 16

/** The neck and shoulders: the neck follows the head, the shoulders stay put. */
export function bodyScene(i: SceneInput, c: Pose): { body: Outline; edge: Outline } {
  const { dx, dy, tilt } = c
  const lift = (y: number): number => 1000 + (y - 1000) * (1 + 0.012 * i.breath) + dy
  const sx = (x: number): number => 440 + dx + (x - 440) * Math.cos(tilt) * (1 - 0.04 * Math.abs(i.bx))
  const cn = 440 + dx + (c.jx - 440 - dx) * 0.3
  // The neck's top stays low and narrow inside the head, so it only shows below the jaw.
  const top = cn + (c.jx - cn) * 0.7
  const topY = c.jy - PIVOT + 105
  const shape: Pt[] = [
    [top - 76, topY],
    [cn - 92, lift(500)],
    [cn - 102, lift(560)],
    [sx(225) - dx * 0.2, lift(628 - tilt * 140)],
    [sx(95), lift(700 - tilt * 200)],
    [sx(40), lift(745 - tilt * 200)],
    [sx(25), lift(810)],
    [sx(25), lift(1100)],
    [sx(855), lift(1100)],
    [sx(855), lift(810)],
    [sx(840), lift(745 + tilt * 200)],
    [sx(785), lift(700 + tilt * 200)],
    [sx(655) - dx * 0.2, lift(628 + tilt * 140)],
    [cn + 102, lift(560)],
    [cn + 92, lift(500)],
    [top + 76, topY],
  ]
  return { body: shape, edge: inset(shape, EDGE) }
}

const MOTES = [
  [-250, 5, 9, 0],
  [215, 4, 11, 0.35],
  [-200, 3.2, 8, 0.62],
  [270, 5.5, 13, 0.12],
  [-300, 3.6, 12, 0.8],
  [195, 3, 10, 0.55],
] as const

/** The specks of light drifting up past the head: lane, size, seconds to rise, head start. */
export function motes(i: SceneInput, c: Pose): Dot[] {
  return MOTES.map(([lane, size, period, offset]) => {
    const t = (i.drift / period + offset) % 1
    return { x: c.jx + lane + 10 * Math.sin(t * Math.PI * 2 + offset * 7), y: 560 - t * 520, r: size * Math.sin(t * Math.PI) }
  })
}
