// The phone as a solid, one unit to 100 points of its screen, and the things that fly round it.
import * as THREE from 'three'
import { BODY, SCREEN } from './size.ts'

export type Part = 'glass' | 'seal' | 'metal' | 'back' | 'lens' | 'plate'
type Vec = [number, number, number]
type Turn = (v: Vec) => Vec
type Ring = [inset: number, z: number]
const as: Turn = v => v

/** A rounded rectangle whose corners ease in and out of the straights, as a real phone's do. */
function outline(w: number, h: number, r: number, turn: number, n = 2.35) {
  const points: [number, number, number, number][] = [], x0 = w / 2 - r, y0 = h / 2 - r, e = 2 / n
  for (let q = 0; q < 4; q++) for (let i = 0; i <= turn; i++) {
    const a = ((q + i / turn) * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a)
    const sx = Math.abs(c) < 1e-9 ? 0 : Math.sign(c), sy = Math.abs(s) < 1e-9 ? 0 : Math.sign(s)
    const nx = sx * Math.abs(c) ** (2 - e), ny = sy * Math.abs(s) ** (2 - e), l = Math.hypot(nx, ny)
    const cx = q === 0 || q === 3 ? x0 : -x0, cy = q < 2 ? y0 : -y0
    points.push([cx + r * sx * Math.abs(c) ** e, cy + r * sy * Math.abs(s) ** e, nx / l, ny / l])
  }
  return points
}

class Loft {
  private readonly p: number[] = []
  private readonly n: number[] = []
  private readonly i: number[] = []

  /** Rings of the outline, set in by `d` at height `z`, with the surface between one and the next. */
  loft(w: number, h: number, r: number, rings: Ring[], turn: number, place = as, face = as) {
    const start = this.p.length / 3
    let count = 0
    rings.forEach(([d, z], j) => {
      const a = rings[Math.max(0, j - 1)]!, b = rings[Math.min(rings.length - 1, j + 1)]!
      let nd = -(b[1] - a[1]), nz = -(b[0] - a[0])
      const l = Math.hypot(nd, nz) || 1
      nd /= l
      nz /= l
      const ring = outline(w - 2 * d, h - 2 * d, Math.max(0.004, r - d), turn)
      count = ring.length
      for (const [x, y, nx, ny] of ring) { this.p.push(...place([x, y, z])); this.n.push(...face([nx * nd, ny * nd, nz])) }
    })
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < count; i++) {
      const a = start + j * count + i, b = start + j * count + ((i + 1) % count), c = a + count, d = b + count
      this.i.push(a, c, b, b, c, d)
    }
    return this
  }

  cap(w: number, h: number, r: number, z: number, up: 1 | -1, turn: number, place = as, face = as) {
    const start = this.p.length / 3, ring = outline(w, h, r, turn)
    this.p.push(...place([0, 0, z]))
    this.n.push(...face([0, 0, up]))
    for (const [x, y] of ring) { this.p.push(...place([x, y, z])); this.n.push(...face([0, 0, up])) }
    for (let i = 0; i < ring.length; i++) {
      const a = start + 1 + i, b = start + 1 + ((i + 1) % ring.length)
      this.i.push(start, ...(up > 0 ? [a, b] : [b, a]))
    }
    return this
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setIndex(this.i)
    return g
  }
}

const quarter = (n: number, at: (sin: number, cos: number) => Ring) => Array.from({ length: n + 1 }, (_, i) => at(Math.sin(((i / n) * Math.PI) / 2), Math.cos(((i / n) * Math.PI) / 2)))

/** The phone in parts, each with a material of its own. */
export function phoneParts(): Record<Part, THREE.BufferGeometry> {
  const { w, h, r, t } = BODY, turn = 24, top = t / 2, lip = 0.075, drop = 0.03, edge = 0.042
  const part = { glass: new Loft(), seal: new Loft(), metal: new Loft(), back: new Loft(), lens: new Loft(), plate: new Loft() }
  const rim = quarter(8, (s, c) => [edge + lip * (1 - s), top - drop * (1 - c)]), y0 = top - drop - 0.012
  const inside = [w - 2 * (edge + lip), h - 2 * (edge + lip), r - edge - lip] as const
  part.glass.cap(...inside, top, 1, turn).loft(w, h, r, rim, turn)
  part.seal.loft(w, h, r, [[edge, top - drop], [edge - 0.003, y0]], turn).loft(w, h, r, [[edge - 0.003, -y0], [edge, -top + drop]], turn)
  part.metal.loft(w, h, r, Array.from({ length: 23 }, (_, i): Ring => { const u = 1 - i / 11; return [(edge - 0.003) * Math.abs(u) ** 7 + 0.006 * u * u, y0 * u] }), turn)
  part.back.loft(w, h, r, rim.map(([d, z]): Ring => [d, -z]).reverse(), turn).cap(...inside, -top, -1, turn)
  const button = (side: 1 | -1, y: number, long: number) => {
    const out = side * (w / 2 - 0.006), wide = 0.17
    const place: Turn = ([a, b, c]) => [out + side * c, y + b, -side * a], face: Turn = ([a, b, c]) => [side * c, b, -side * a]
    part.metal.loft(wide, long, wide / 2, [[0, -0.02], [0, 0.026], [0.006, 0.034], [0.02, 0.038]], 6, place, face).cap(wide - 0.04, long - 0.04, wide / 2 - 0.02, 0.038, 1, 6, place, face)
  }
  button(1, 1.35, 1)
  button(-1, 2.42, 0.36)
  button(-1, 1.72, 0.62)
  button(-1, 0.94, 0.62)
  const cx = 1.12, cy = 2.98, behind: Turn = ([a, b, c]) => [cx - a, cy + b, -top - c], facing: Turn = ([a, b, c]) => [-a, b, -c]
  part.metal.loft(1.36, 2.36, 0.62, [[-0.02, -0.02], [0, 0.04], [0.02, 0.095], [0.06, 0.118]], 16, behind, facing)
  part.plate.cap(1.24, 2.24, 0.56, 0.118, 1, 16, behind, facing)
  for (const dy of [0.53, -0.53]) {
    const lens: Turn = ([a, b, c]) => [cx - a, cy + dy + b, -top - 0.118 - c]
    part.metal.loft(0.86, 0.86, 0.43, [[0, -0.01], [0, 0.05], [0.014, 0.066], [0.05, 0.07], [0.058, 0.056]], 12, lens, facing)
    part.lens.cap(0.75, 0.75, 0.375, 0.056, 1, 12, lens, facing)
  }
  return Object.fromEntries(Object.entries(part).map(([k, l]) => [k, l.build()])) as Record<Part, THREE.BufferGeometry>
}

/** The lit part of the glass, with the picture's own coordinates. */
export function screenPlane() {
  const ring = outline(SCREEN.w, SCREEN.h, SCREEN.r, 16, 2.2), z = BODY.t / 2 + 0.004, p = [0, 0, z], uv = [0.5, 0.5], n = [0, 0, 1], i: number[] = []
  for (const [x, y] of ring) { p.push(x, y, z); uv.push(x / SCREEN.w + 0.5, y / SCREEN.h + 0.5); n.push(0, 0, 1) }
  for (let k = 0; k < ring.length; k++) i.push(0, 1 + k, 1 + ((k + 1) % ring.length))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(i)
  return g
}

/** A plectrum, about 1 unit tall. */
export function pick() {
  const s = new THREE.Shape()
  s.moveTo(0, -0.56)
  s.bezierCurveTo(0.16, -0.56, 0.5, 0.05, 0.48, 0.26)
  s.bezierCurveTo(0.46, 0.5, 0.2, 0.52, 0, 0.52)
  s.bezierCurveTo(-0.2, 0.52, -0.46, 0.5, -0.48, 0.26)
  s.bezierCurveTo(-0.5, 0.05, -0.16, -0.56, 0, -0.56)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.04, bevelSegments: 5, curveSegments: 20 })
  g.center()
  return g
}

/** A plate, about 1.2 across, its face along +z. */
export function plate() {
  const side = [[0, 0.03], [0.3, 0.03], [0.4, 0.045], [0.46, 0.1], [0.6, 0.15], [0.625, 0.14], [0.6, 0.115], [0.47, 0.05], [0.36, -0.02], [0.3, -0.03], [0, -0.03]] as const
  const curve = new THREE.SplineCurve(side.map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.LatheGeometry(curve.getPoints(44), 56)
  g.rotateX(Math.PI / 2)
  return g
}

/** A leaf that curls, about 1.3 long. Its underside is a second skin, so both sides can be lit. */
export function leaf() {
  const along = 18, across = 8, p: number[] = [], i: number[] = []
  for (let a = 0; a <= along; a++) for (let c = 0; c <= across; c++) {
    const t = a / along, u = (c / across) * 2 - 1, wide = 0.42 * Math.sin(Math.PI * t ** 0.78) ** 0.85
    p.push(u * wide, (t - 0.5) * 1.3, 0.16 * Math.abs(u) ** 1.4 * wide * 2 + 0.24 * Math.sin(t * 2.6) - 0.05 * Math.cos(u * 9 + t * 20) * Math.abs(u) * wide)
  }
  for (let a = 0; a < along; a++) for (let c = 0; c < across; c++) {
    const k = a * (across + 1) + c, m = k + across + 1
    i.push(k, k + 1, m, k + 1, m + 1, m)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex(i)
  g.computeVertexNormals()
  g.center()
  return g
}

/** A strip of paper with a twist. */
export function streamer() {
  const g = new THREE.PlaneGeometry(0.3, 0.86, 2, 14), p = g.getAttribute('position') as THREE.BufferAttribute
  for (let k = 0; k < p.count; k++) {
    const y = p.getY(k), a = y * 2.4, x = p.getX(k)
    p.setXYZ(k, x * Math.cos(a), y, x * Math.sin(a) + 0.1 * Math.sin(y * 5))
  }
  g.computeVertexNormals()
  return g
}

/** A runner's number, a little bent. */
export function bib() {
  const g = new THREE.PlaneGeometry(1.5, 1.15, 14, 2), p = g.getAttribute('position') as THREE.BufferAttribute
  for (let k = 0; k < p.count; k++) p.setZ(k, 0.18 * Math.cos(p.getX(k) * 1.9) + 0.03 * Math.sin(p.getY(k) * 7))
  g.computeVertexNormals()
  return g
}

/** An app that isn't one yet: a round-cornered block. */
export function block() {
  const w = 0.94, t = 0.3, rim = 0.09, side = quarter(6, (s, c) => [rim * (1 - s), t / 2 - rim * (1 - c)])
  const faces: Ring[] = [...side, ...side.map(([d, z]): Ring => [d, -z]).reverse()]
  return new Loft().cap(w - 2 * rim, w - 2 * rim, 0.17, t / 2, 1, 10).loft(w, w, 0.26, faces, 10).cap(w - 2 * rim, w - 2 * rim, 0.17, -t / 2, -1, 10).build()
}
