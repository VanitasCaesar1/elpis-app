// Persona's drawing as a pure function, ported from Persona 0.3.0 (scene.ts, expressions.ts, theme.ts),
// bust body only. Everything is in the source's 880 by 1000 drawing units, so it can be checked
// coordinate for coordinate against the TypeScript.

import CoreGraphics
import Foundation

struct EyePose {
  var open = 1.0, size = 1.0, smile = 0.0, inner = 0.0, outer = 0.0, flat = 0.0
}

struct FacePose {
  var left = EyePose()
  var right = EyePose()
  var glow = 0.75
  var tilt = 0.0, nod = 0.0, lookX = 0.0, lookY = 0.0
  var pulse = 0.0, rate = 1.0
  var orbit = 0.0, ping = 0.0, shut = 0.0, shake = 0.0
}

struct SceneInput {
  var ex = 0.0, ey = 0.0, hx = 0.0, hy = 0.0, bx = 0.0, by = 0.0
  var blinkL = 0.0, blinkR = 0.0
  var face = FacePose()
  var phase = 0.0, breath = 0.0, drift = 0.0
}

/// A small filled circle, for the renderer to light softly.
struct Dot {
  let x, y, r: Double
}

struct PersonaScene {
  let aura, motes, body, edge, head, face, bloomL, bloomR, eyes, orbitBack, extras: CGPath
  /// The circles in `motes`, and the ones in `extras` that are filled rather than rippling.
  let moteDots, extraDots: [Dot]
  let glow: Double
}

struct SpringConfig {
  let stiffness, damping, mass: Double
}

enum PersonaSprings {
  static let eyes = SpringConfig(stiffness: 520, damping: 34, mass: 1)
  static let head = SpringConfig(stiffness: 170, damping: 19, mass: 1)
  static let body = SpringConfig(stiffness: 60, damping: 11, mass: 1)
  static let face = SpringConfig(stiffness: 230, damping: 21, mass: 1)
}

/// Idle timings, in seconds.
enum PersonaIdle {
  static let breath = 3.0
  static let blinkEvery = 3.4
  static let blinkClose = 0.08
  static let blinkOpen = 0.14
}

private func eyes(
  open: Double = 1, size: Double = 1, smile: Double = 0, inner: Double = 0, outer: Double = 0,
  flat: Double = 0
) -> EyePose {
  EyePose(open: open, size: size, smile: smile, inner: inner, outer: outer, flat: flat)
}

private func pose(
  _ both: EyePose = EyePose(), left: EyePose? = nil, right: EyePose? = nil, glow: Double = 0.75,
  tilt: Double = 0, nod: Double = 0, lookX: Double = 0, lookY: Double = 0, pulse: Double = 0,
  rate: Double = 1, orbit: Double = 0, ping: Double = 0, shut: Double = 0, shake: Double = 0
) -> FacePose {
  FacePose(
    left: left ?? both, right: right ?? both, glow: glow, tilt: tilt, nod: nod, lookX: lookX,
    lookY: lookY, pulse: pulse, rate: rate, orbit: orbit, ping: ping, shut: shut, shake: shake)
}

let personaExpressions: [String: FacePose] = [
  "neutral": pose(),
  "happy": pose(eyes(size: 1.06, smile: 1), glow: 0.95, tilt: 0.06, nod: 0.07),
  "surprised": pose(eyes(open: 1.3, size: 1.16), glow: 1, nod: 0.1),
  "sad": pose(eyes(open: 0.92, size: 0.95, outer: 0.5), glow: 0.4, nod: -0.15, lookY: 0.6),
  "annoyed": pose(eyes(inner: 0.55, flat: 0.12), glow: 0.6, nod: -0.04),
  "sleepy": pose(
    eyes(size: 0.98, flat: 0.6), glow: 0.3, tilt: 0.1, nod: -0.12, lookY: 0.3, pulse: 0.12,
    rate: 0.25),
  "curious": pose(
    left: eyes(open: 1.12, size: 1.1), right: eyes(open: 0.86, size: 0.96, flat: 0.2), glow: 0.85,
    tilt: 0.17, lookX: 0.5),
  "thinking": pose(
    eyes(flat: 0.18), glow: 0.7, tilt: -0.08, lookX: -0.6, lookY: -0.6, pulse: 0.2, rate: 0.55),
  "listening": pose(eyes(open: 1.05), glow: 0.85, tilt: 0.05, pulse: 0.16, rate: 0.75),
  "speaking": pose(glow: 0.82, pulse: 0.3, rate: 3.4),
  "loading": pose(eyes(open: 0.96), glow: 0.8, nod: 0.04, pulse: 0.06, rate: 0.7, orbit: 1),
  "notify": pose(
    eyes(open: 1.1, size: 1.04), glow: 0.9, tilt: -0.07, lookX: 0.55, lookY: -0.45, pulse: 0.08,
    rate: 0.9, ping: 1),
  "asleep": pose(
    eyes(size: 0.96), glow: 0.22, tilt: 0.16, nod: -0.22, lookY: 0.4, pulse: 0.1, rate: 0.2,
    shut: 1),
  "alert": pose(
    eyes(open: 1.4, size: 1.12), glow: 1, nod: 0.16, pulse: 0.22, rate: 5.2, shake: 0.018),
]

private func mixEye(_ a: EyePose, _ b: EyePose, _ t: Double) -> EyePose {
  EyePose(
    open: a.open + (b.open - a.open) * t,
    size: a.size + (b.size - a.size) * t,
    smile: a.smile + (b.smile - a.smile) * t,
    inner: a.inner + (b.inner - a.inner) * t,
    outer: a.outer + (b.outer - a.outer) * t,
    flat: a.flat + (b.flat - a.flat) * t)
}

/// The pose `t` of the way from `a` to `b`. A spring's overshoot carries a little past `b`.
func mixFace(_ a: FacePose, _ b: FacePose, _ t: Double) -> FacePose {
  func mix(_ from: Double, _ to: Double) -> Double { from + (to - from) * t }
  return FacePose(
    left: mixEye(a.left, b.left, t), right: mixEye(a.right, b.right, t),
    glow: mix(a.glow, b.glow), tilt: mix(a.tilt, b.tilt), nod: mix(a.nod, b.nod),
    lookX: mix(a.lookX, b.lookX), lookY: mix(a.lookY, b.lookY), pulse: mix(a.pulse, b.pulse),
    rate: mix(a.rate, b.rate), orbit: mix(a.orbit, b.orbit), ping: mix(a.ping, b.ping),
    shut: mix(a.shut, b.shut), shake: mix(a.shake, b.shake))
}

func restInput() -> SceneInput { SceneInput() }

// MARK: - Geometry

// The head, measured from the reference: 318 wide, 455 tall.
private let RX = 159.0
private let RZ = 150.0
private let UP = 165.0
private let DOWN = 290.0
/// The head turns about a point this far below its middle: the top of the neck.
private let PIVOT = 110.0
private let HEAD_X = 440.0
private let HEAD_Y = 200.0
private let FOCAL = 1500.0
/// The chin sticks out in front of the skull, so turning the head swings it sideways.
private let CHIN_FORWARD = 50.0
private let YAW = 0.52
private let PITCH_UP = 0.36
private let PITCH_DOWN = 0.28
private let ROLL = -0.15
private let SLIDE = 40.0

private let EYE_LON = 0.454
private let EYE_V = -0.26
private let EYE_A = 0.172
private let EYE_B = 0.107
private let EYE_REST_WIDTH = 52.0

/// How far the head leans into a turn and how far the chin dips mid-turn.
private let ARC_LEAN = -0.09
private let ARC_DIP = 0.07
private let FLOAT_S = 6.4
private let SWAY_S = 9.7
private let AURA_RX = 360.0
private let AURA_RY = 340.0
private let EDGE = 11.0
private let ORBIT_WIDTH = 1.45
private let ORBIT_FLAT = 0.3
private let ORBIT_DROP = 0.2
private let ORBIT_DOT = 15.0
private let PING_DOT = 11.0
private let PING_SPREAD = 46.0

private struct Mote {
  let lane, size, period, offset: Double
}
private let MOTES = [
  Mote(lane: -250, size: 5, period: 9, offset: 0),
  Mote(lane: 215, size: 4, period: 11, offset: 0.35),
  Mote(lane: -200, size: 3.2, period: 8, offset: 0.62),
  Mote(lane: 270, size: 5.5, period: 13, offset: 0.12),
  Mote(lane: -300, size: 3.6, period: 12, offset: 0.8),
  Mote(lane: 195, size: 3, period: 10, offset: 0.55),
]

private let LON_STEPS = 48
// Dense near the chin, where the outline turns fastest.
private let RING_V: [Double] = [
  -1, -0.99, -0.975, -0.95, -0.91, -0.86, -0.8, -0.72, -0.56, -0.4, -0.2, 0, 0.2, 0.4, 0.58, 0.72,
  0.84, 0.92, 0.97, 1,
]

private typealias Pt = SIMD2<Double>

/// A ring of the head's surface before it is turned: only the camera changes between frames.
private struct Ring {
  let r, y, chin: Double
  init(_ v: Double) {
    r = v >= 0 ? (1 - v * v).squareRoot() : (1 - pow(-v, 1.8)).squareRoot()
    y = -(v >= 0 ? UP : DOWN) * v - PIVOT
    chin = v < 0 ? CHIN_FORWARD * pow(-v, 1.5) : 0
  }
}
private struct Samples {
  let rings: [Ring]
  let longitudes: [(sin: Double, cos: Double)]

  init(_ heights: [Double], _ steps: Int) {
    rings = heights.map(Ring.init)
    longitudes = (0..<steps).map {
      let lon = Double($0) / Double(steps) * .pi * 2
      return (sin(lon), cos(lon))
    }
  }

  /// What the web version uses, and enough for a small figure. Its straight stretches show once the head is as wide
  /// as a phone.
  static let source = Samples(RING_V, LON_STEPS)
  static let fine = Samples(
    zip(RING_V, RING_V.dropFirst()).flatMap { a, b in
      let from = acos(a), to = acos(b)
      return (0..<3).map { cos(from + (to - from) * Double($0) / 3) }
    } + [1], 96)
}

private func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double { min(hi, max(lo, v)) }
private func sgn(_ v: Double) -> Double { v > 0 ? 1 : v < 0 ? -1 : 0 }
private func point(_ p: Pt) -> CGPoint { CGPoint(x: p.x, y: p.y) }

/// A closed curve through the midpoints of the polygon's sides, with its corners as controls.
private func addClosedSmooth(_ pts: [Pt], to path: CGMutablePath) {
  let n = pts.count
  if n == 0 { return }
  path.move(to: point((pts[n - 1] + pts[0]) / 2))
  for i in 0..<n {
    path.addQuadCurve(to: point((pts[i] + pts[(i + 1) % n]) / 2), control: point(pts[i]))
  }
  path.closeSubpath()
}

private func closedSmooth(_ pts: [Pt]) -> CGPath {
  let path = CGMutablePath()
  addClosedSmooth(pts, to: path)
  return path
}

/// A circle as four cubics from its left point, in either winding, so a ring is one of each.
private func addCircle(_ x: Double, _ y: Double, _ r: Double, back: Bool = false, to path: CGMutablePath) {
  let k = r * 0.5522847498
  let s = back ? -1.0 : 1.0
  path.move(to: CGPoint(x: x - r, y: y))
  path.addCurve(
    to: CGPoint(x: x, y: y + s * r), control1: CGPoint(x: x - r, y: y + s * k),
    control2: CGPoint(x: x - k, y: y + s * r))
  path.addCurve(
    to: CGPoint(x: x + r, y: y), control1: CGPoint(x: x + k, y: y + s * r),
    control2: CGPoint(x: x + r, y: y + s * k))
  path.addCurve(
    to: CGPoint(x: x, y: y - s * r), control1: CGPoint(x: x + r, y: y - s * k),
    control2: CGPoint(x: x + k, y: y - s * r))
  path.addCurve(
    to: CGPoint(x: x - r, y: y), control1: CGPoint(x: x - k, y: y - s * r),
    control2: CGPoint(x: x - r, y: y - s * k))
  path.closeSubpath()
}

/// The outline of a set of points (Andrew's monotone chain).
private func hull(_ points: inout [Pt]) -> [Pt] {
  points.sort { $0.x < $1.x || ($0.x == $1.x && $0.y < $1.y) }
  func cross(_ o: Pt, _ a: Pt, _ b: Pt) -> Double {
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  }
  var lower: [Pt] = []
  var upper: [Pt] = []
  lower.reserveCapacity(128)
  upper.reserveCapacity(128)
  for p in points {
    while lower.count >= 2 && cross(lower[lower.count - 2], lower[lower.count - 1], p) <= 0 {
      lower.removeLast()
    }
    lower.append(p)
  }
  for p in points.reversed() {
    while upper.count >= 2 && cross(upper[upper.count - 2], upper[upper.count - 1], p) <= 0 {
      upper.removeLast()
    }
    upper.append(p)
  }
  lower.removeLast()
  upper.removeLast()
  return lower + upper
}

/// The farthest point in each direction from the middle: all an egg's outline needs, and quicker than sorting every point.
private func rim(_ points: [Pt]) -> [Pt] {
  let (lo, hi) = bounds(points)
  let middle = (lo + hi) / 2, half = pointwiseMax((hi - lo) / 2, Pt(1e-6, 1e-6))
  let count = 256
  var far = [Double](repeating: -1, count: count)
  var best = [Pt](repeating: middle, count: count)
  for p in points {
    // Seen as a circle, so directions are spread evenly along a tall outline.
    let d = (p - middle) / half
    let reach = d.x * d.x + d.y * d.y
    if reach < 0.6 { continue }
    let at = min(count - 1, Int((atan2(d.y, d.x) / (2 * .pi) + 0.5) * Double(count)))
    if reach > far[at] {
      far[at] = reach
      best[at] = p
    }
  }
  return zip(best, far).filter { $0.1 > 0 }.map(\.0)
}

private struct Cam {
  let jx, jy, cosYaw, sinYaw, cosPitch, sinPitch, cosRoll, sinRoll: Double

  /// A point of the head's own space, turned and projected.
  @inline(__always)
  func project(_ x: Double, _ y: Double, _ z: Double) -> Pt {
    let x1 = x * cosYaw + z * sinYaw
    let z1 = -x * sinYaw + z * cosYaw
    let y2 = y * cosPitch - z1 * sinPitch
    let z2 = y * sinPitch + z1 * cosPitch
    let x3 = x1 * cosRoll - y2 * sinRoll
    let y3 = x1 * sinRoll + y2 * cosRoll
    let s = FOCAL / (FOCAL - z2)
    return Pt(jx + x3 * s, jy + y3 * s)
  }

  /// A point on the head, by longitude and height `v` (-1 chin, 0 middle, 1 crown).
  func onHead(_ lon: Double, _ v: Double) -> Pt {
    let ring = Ring(v)
    return project(RX * ring.r * sin(lon), ring.y, RZ * ring.r * cos(lon) + ring.chin)
  }
}

private struct Lids {
  /// Which eye: -1 left, 1 right.
  let side, smile, inner, outer, flat: Double
}

/// An eye: a pill-shaped ring on the surface. A smile bends it into an arch; the lids cut its top off.
private func pill(
  _ c: Cam, _ lon: Double, _ v: Double, _ a: Double, _ b: Double, _ e: Double, _ l: Lids
) -> [Pt] {
  var out: [Pt] = []
  out.reserveCapacity(32)
  let flat = clamp(l.flat, 0, 1)
  let inner = clamp(l.inner, 0, 1)
  let outer = clamp(l.outer, 0, 1)
  let smile = clamp(l.smile, 0, 1.2)
  for i in 0..<32 {
    let th = Double(i) / 32 * .pi * 2
    let cs = cos(th)
    let sn = sin(th)
    let roundX = sgn(cs) * pow(abs(cs), e)
    let roundY = sgn(sn) * pow(abs(sn), e)
    // The happy eye: a band of even thickness along a low arch, its ends rounded.
    let tx = 0.9
    let ty = -1.24 * cs
    let tl = hypot(tx, ty)
    let side = sgn(sn) * max(0, 1 - cs * cs * cs * cs).squareRoot()
    let end = cs * abs(cs * cs * cs)
    let archX = cs * 0.8 + 0.34 * ((-ty / tl) * side + (tx / tl) * end)
    let archY = 0.62 * (1 - cs * cs) - 0.12 + 0.34 * ((tx / tl) * side + (ty / tl) * end)
    // The lid: a straight line across the eye, lower toward the nose or the outer corner.
    let toNose = (1 - l.side * cs) / 2
    let lid = max(-0.82, 1 - 2 * (flat + inner * toNose + outer * (1 - toNose)))
    let x = roundX + (archX - roundX) * smile
    let y = min(roundY + (archY - roundY) * smile, lid)
    out.append(c.onHead(lon + a * x, v + b * y))
  }
  return out
}

private func bounds(_ pts: [Pt]) -> (lo: Pt, hi: Pt) {
  var lo = Pt(.infinity, .infinity)
  var hi = -lo
  for p in pts {
    lo = pointwiseMin(lo, p)
    hi = pointwiseMax(hi, p)
  }
  return (lo, hi)
}

/// A soft oval of light round a ring: its bounding box, grown.
private func bloom(_ pts: [Pt], _ k: Double, _ pad: Double) -> CGPath {
  let (lo, hi) = bounds(pts)
  let c = (lo + hi) / 2
  // An eye squashed against the head's edge keeps its light tight to it.
  let squash = clamp((hi.x - lo.x) / EYE_REST_WIDTH, 0.2, 1)
  let rx = (hi.x - lo.x) / 2 * k + pad * squash
  let ry = (hi.y - lo.y) / 2 * k + pad
  var out: [Pt] = []
  out.reserveCapacity(12)
  for i in 0..<12 {
    let th = Double(i) / 12 * .pi * 2
    out.append(Pt(c.x + rx * cos(th) * 1.08, c.y + ry * sin(th) * 1.08))
  }
  return closedSmooth(out)
}

/// The outline moved `d` inward, so a stroke `2d` wide lies just inside the shape.
private func inset(_ pts: [Pt], _ d: Double) -> [Pt] {
  let n = pts.count
  var area = 0.0
  for i in 0..<n {
    let p = pts[i]
    let q = pts[(i + 1) % n]
    area += p.x * q.y - q.x * p.y
  }
  let sign = area > 0 ? 1.0 : -1.0
  let normals: [Pt] = (0..<n).map { i in
    let p = pts[i]
    let q = pts[(i + 1) % n]
    var len = hypot(q.x - p.x, q.y - p.y)
    if len == 0 { len = 1 }
    return Pt(-sign * (q.y - p.y) / len, sign * (q.x - p.x) / len)
  }
  return (0..<n).map { i in
    let a = normals[(i + n - 1) % n]
    let b = normals[i]
    // The miter, capped so a sharp corner can't throw the point far away.
    let k = d / max(0.35, 1 + a.x * b.x + a.y * b.y)
    return pts[i] + (a + b) * k
  }
}

/// Cuts each corner twice over (Chaikin), so the outline has no kinks.
private func rounded(_ pts: [Pt], _ passes: Int) -> [Pt] {
  var cur = pts
  for _ in 0..<passes {
    var next: [Pt] = []
    let n = cur.count
    next.reserveCapacity(n * 2)
    for i in 0..<n {
      let a = cur[i]
      let b = cur[(i + 1) % n]
      next.append(a * 0.75 + b * 0.25)
      next.append(a * 0.25 + b * 0.75)
    }
    cur = next
  }
  return cur
}

// MARK: - The scene

/// `asSource` samples the head exactly as the web version does, for comparing the two. `isSmall` is for a figure
/// no wider than a thumb, and takes a fraction of the time.
func computeScene(_ i: SceneInput, asSource: Bool = false, isSmall: Bool = false) -> PersonaScene {
  let samples = asSource || isSmall ? Samples.source : Samples.fine
  let face = i.face
  // Shut eyes (asleep) sit on top of every blink.
  let blinkL = max(i.blinkL, face.shut)
  let blinkR = max(i.blinkR, face.shut)
  let orbit = face.orbit
  let ping = face.ping

  let float = sin(i.drift / FLOAT_S * .pi * 2)
  let sway = sin(i.drift / SWAY_S * .pi * 2)

  // Two sines out of step, so a fast pulse reads as speech, not a metronome.
  let turn = i.phase * .pi * 2
  let pulse = face.pulse * (0.62 * sin(turn) + 0.38 * sin(turn * 1.73 + 1))
  let glow = clamp(face.glow + 0.4 * pulse, 0, 1)

  let dx = i.bx * 16
  let dy = i.by * 10 - float * 2
  let tilt = i.bx * 0.03
  let breathe = 1 + 0.012 * i.breath
  func lift(_ y: Double) -> Double { 1000 + (y - 1000) * breathe + dy }

  // A turn follows an arc: while the head is ahead of the body it leans in and the chin dips.
  let turning = i.hx - i.bx
  let yaw = i.hx * YAW
  let pitch =
    (i.hy < 0 ? -i.hy * PITCH_UP : -i.hy * PITCH_DOWN) + face.nod + pulse * 0.025
    - min(1, abs(turning)) * ARC_DIP
  let roll =
    i.hx * ROLL + face.tilt + sway * 0.014 + clamp(turning, -1, 1) * ARC_LEAN
    + face.shake * sin(turn * 2.3 + 0.4)
  let cam = Cam(
    jx: HEAD_X + dx * 0.6 + i.hx * SLIDE + sway * 3,
    jy: HEAD_Y + PIVOT + dy * 0.8 + i.hy * 18 - i.breath * 3 - float * 6,
    cosYaw: cos(yaw), sinYaw: sin(yaw), cosPitch: cos(pitch), sinPitch: sin(pitch),
    cosRoll: cos(roll), sinRoll: sin(roll))

  // Head: the outline of every point on the surface.
  var cloud: [Pt] = []
  cloud.reserveCapacity(samples.rings.count * samples.longitudes.count)
  for ring in samples.rings {
    let across = RX * ring.r
    let deep = RZ * ring.r
    for lon in samples.longitudes {
      cloud.append(cam.project(across * lon.sin, ring.y, deep * lon.cos + ring.chin))
    }
  }
  let (lo, hi) = bounds(cloud)
  var outline = asSource ? cloud : rim(cloud)
  let head = closedSmooth(rounded(hull(&outline), 2))
  let headCx = (lo.x + hi.x) / 2
  let headCy = (lo.y + hi.y) / 2
  let headW = hi.x - lo.x
  let headH = hi.y - lo.y

  // Loading: three dots on a tilted halo round the crown; the near half passes in front.
  let orbitBack = CGMutablePath()
  let extras = CGMutablePath()
  var extraDots: [Dot] = []
  let spin = turn
  if orbit > 0.01 {
    let rx = headW / 2 * ORBIT_WIDTH
    let ry = rx * ORBIT_FLAT
    let cr = cos(roll)
    let sr = sin(roll)
    for k in 0..<3 {
      let a = spin + Double(k) * .pi * 2 / 3
      let lx = rx * cos(a)
      let ly = ry * sin(a)
      let x = headCx + lx * cr - ly * sr
      let y = lo.y + headH * ORBIT_DROP + lx * sr + ly * cr
      let near = sin(a)
      let r = ORBIT_DOT * orbit * (1 + 0.28 * near)
      if r < 0.3 { continue }
      addCircle(x, y, r, to: near >= 0 ? extras : orbitBack)
      if near >= 0 { extraDots.append(Dot(x: x, y: y, r: r)) }
    }
  }

  // Notify: a dot beside the head, a ripple spreading from it on the pulse's clock.
  if ping > 0.01 {
    let x = headCx + headW * 0.62
    let y = headCy - headH * 0.36
    let r = PING_DOT * ping * (1 + 0.08 * sin(turn * 2))
    addCircle(x, y, r, to: extras)
    extraDots.append(Dot(x: x, y: y, r: r))
    let f = i.phase - i.phase.rounded(.down)
    let ring = r + 4 + PING_SPREAD * f
    let width = 5 * (1 - f) * ping
    if width > 0.3 {
      addCircle(x, y, ring, to: extras)
      addCircle(x, y, ring - width, back: true, to: extras)
    }
  }

  // Eyes slide ahead of the head; while loading they follow the leading dot round.
  let chase = orbit * cos(spin)
  let lead = clamp((i.ex - i.hx) * 0.8 + face.lookX * 0.14 + chase * 0.18, -0.26, 0.26)
  let eyeV =
    EYE_V - clamp((i.ey - i.hy) * 0.16 + face.lookY * 0.08 - orbit * sin(spin) * 0.04, -0.16, 0.16)
  let swell = 1 + 0.05 * pulse
  func eye(_ side: Double, _ blink: Double, _ pose: EyePose) -> [Pt] {
    let size = max(0.3, pose.size) * swell
    let wide = EYE_A * size * (1 + 0.22 * blink)
    let tall = EYE_B * size * clamp(pose.open, 0.1, 1.6) * (1 - 0.8 * blink)
    // The eye never slides past the side of the head that faces us.
    let limb = Double.pi / 2 - 0.1 - wide
    let lon = clamp(side * EYE_LON + lead, -limb - yaw, limb - yaw)
    return pill(
      cam, lon, eyeV, wide, tall, 1 - 0.3 * blink,
      Lids(side: side, smile: pose.smile, inner: pose.inner, outer: pose.outer, flat: pose.flat))
  }
  let left = eye(-1, blinkL, face.left)
  let right = eye(1, blinkR, face.right)
  let eyePath = CGMutablePath()
  addClosedSmooth(left, to: eyePath)
  addClosedSmooth(right, to: eyePath)

  // The light the eyes throw on the face: a patch of surface that stops at the head's edge.
  let facing = Double.pi / 2 - 0.16
  let glowPts: [Pt] = (0..<20).map { s in
    let th = Double(s) / 20 * .pi * 2
    let lon = clamp(lead + 0.98 * cos(th), -facing - yaw, facing - yaw)
    return cam.onHead(lon, eyeV + 0.02 + 0.34 * sin(th))
  }

  // Body: the neck follows the head, the shoulders stay put.
  let cn = 440 + dx + (cam.jx - 440 - dx) * 0.3
  let top = cn + (cam.jx - cn) * 0.7
  let topY = cam.jy - PIVOT + 105
  func sx(_ x: Double) -> Double { 440 + dx + (x - 440) * cos(tilt) * (1 - 0.04 * abs(i.bx)) }
  let shape: [Pt] = [
    Pt(top - 76, topY),
    Pt(cn - 92, lift(500)),
    Pt(cn - 102, lift(560)),
    Pt(sx(225) - dx * 0.2, lift(628 - tilt * 140)),
    Pt(sx(95), lift(700 - tilt * 200)),
    Pt(sx(40), lift(745 - tilt * 200)),
    Pt(sx(25), lift(810)),
    Pt(sx(25), lift(1100)),
    Pt(sx(855), lift(1100)),
    Pt(sx(855), lift(810)),
    Pt(sx(840), lift(745 + tilt * 200)),
    Pt(sx(785), lift(700 + tilt * 200)),
    Pt(sx(655) - dx * 0.2, lift(628 + tilt * 140)),
    Pt(cn + 102, lift(560)),
    Pt(cn + 92, lift(500)),
    Pt(top + 76, topY),
  ]

  // The aura: an oval of light centred low on the face, following the head.
  let centre = cam.onHead(0, -0.5)
  let aura: [Pt] = (0..<12).map { s in
    let th = Double(s) / 12 * .pi * 2
    return Pt(centre.x + AURA_RX * cos(th), centre.y + AURA_RY * sin(th))
  }

  // Motes: each rises on its own lane and clock, swelling in and shrinking away.
  let motes = CGMutablePath()
  var moteDots: [Dot] = []
  for m in MOTES {
    let t = (i.drift / m.period + m.offset).truncatingRemainder(dividingBy: 1)
    let r = m.size * sin(t * .pi)
    if r < 0.3 { continue }
    let x = cam.jx + m.lane + 10 * sin(t * .pi * 2 + m.offset * 7)
    let y = 560 - t * 520
    addCircle(x, y, r, to: motes)
    moteDots.append(Dot(x: x, y: y, r: r))
  }

  return PersonaScene(
    aura: closedSmooth(aura), motes: motes, body: closedSmooth(shape),
    edge: closedSmooth(inset(shape, EDGE)), head: head, face: closedSmooth(glowPts),
    bloomL: bloom(left, 1.12, 16), bloomR: bloom(right, 1.12, 16), eyes: eyePath,
    orbitBack: orbitBack, extras: extras,
    moteDots: moteDots, extraDots: extraDots, glow: glow)
}
