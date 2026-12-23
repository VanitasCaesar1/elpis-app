export interface Point { x: number; y: number }
/** Where a rectangle's corners are on the screen: top left, top right, bottom right, bottom left. */
export type Quad = readonly [Point, Point, Point, Point]

/** Where the point `u`, `v` (each 0 to 1 across the rectangle) is on the screen, however it is turned in depth. */
export function project([a, b, c, d]: Quad, u: number, v: number): Point {
  const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y
  const x1 = b.x - c.x, y1 = b.y - c.y, x2 = d.x - c.x, y2 = d.y - c.y
  const den = x1 * y2 - x2 * y1
  // A rectangle squashed to a line has no depth to speak of.
  const g = den ? (sx * y2 - x2 * sy) / den : 0
  const h = den ? (x1 * sy - sx * y1) / den : 0
  const w = g * u + h * v + 1
  return {
    x: ((b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v + a.x) / w,
    y: ((b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v + a.y) / w,
  }
}

/** The CSS matrix that lays a box `w` by `h`, with its origin at 0 0, exactly on those corners. */
export function laid([a, b, c, d]: Quad, w: number, h: number): string {
  const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y
  const x1 = b.x - c.x, y1 = b.y - c.y, x2 = d.x - c.x, y2 = d.y - c.y
  const den = x1 * y2 - x2 * y1
  const g = den ? (sx * y2 - x2 * sy) / den : 0
  const k = den ? (x1 * sy - sx * y1) / den : 0
  const m = [
    (b.x - a.x + g * b.x) / w, (b.y - a.y + g * b.y) / w, 0, g / w,
    (d.x - a.x + k * d.x) / h, (d.y - a.y + k * d.y) / h, 0, k / h,
    0, 0, 1, 0,
    a.x, a.y, 0, 1,
  ]
  return `matrix3d(${m.map(v => Number(v.toFixed(9))).join()})`
}
