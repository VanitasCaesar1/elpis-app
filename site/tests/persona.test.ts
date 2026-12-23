/// <reference types="bun" />
import { describe, expect, test } from 'bun:test'
import { EXPRESSIONS, mixFace } from '../src/persona/faces.ts'
import { clampGaze, FURTHEST, gazeTo, Motion, SPRINGS, STEP, stepSpring } from '../src/persona/motion.ts'
import { bodyScene, CHIN_FORWARD, DOWN, headOutline, headScene, motes, poseOf, type Pt, RX, RZ, type SceneInput, UP } from '../src/persona/scene.ts'

const settle = (calm: boolean) => {
  const s = { x: 0, v: 0 }
  let peak = 0
  for (let t = 0; t < 2; t += STEP) {
    stepSpring(s, 1, SPRINGS.head, calm)
    peak = Math.max(peak, s.x)
  }
  return { end: s.x, peak }
}

const seeded = () => {
  let n = 1
  return () => ((n = (n * 16807) % 2147483647) / 2147483647)
}

const advance = (m: Motion, seconds: number, chunk = 1 / 60) => {
  for (let i = 0; i < Math.round(seconds / chunk); i++) m.advance(chunk)
}

describe('springs', () => {
  test('arrive, with a little overshoot, and none when calm', () => {
    expect(settle(false).end).toBeCloseTo(1, 3)
    expect(settle(false).peak).toBeGreaterThan(1.01)
    expect(settle(true).end).toBeCloseTo(1, 3)
    expect(settle(true).peak).toBeLessThanOrEqual(1.0001)
  })

  test('eyes lead, head follows, body last', () => {
    const m = new Motion('neutral', false, seeded())
    m.look(0.8, 0)
    advance(m, 0.1)
    const { ex, hx, bx } = m.input
    expect(ex).toBeGreaterThan(hx)
    expect(hx).toBeGreaterThan(bx)
  })

  test('frame size does not change where she ends up', () => {
    const a = new Motion('neutral', false, seeded())
    const b = new Motion('neutral', false, seeded())
    for (const m of [a, b]) m.look(0.5, -0.5)
    advance(a, 1, 1 / 60)
    advance(b, 1, 1 / 30)
    expect(a.input.hx).toBeCloseTo(b.input.hx, 6)
  })
})

describe('gaze', () => {
  test('never goes past its furthest, however far the point', () => {
    for (const far of [1, 100, 1000, 1e7]) {
      const g = gazeTo(far, -far, 240)
      expect(Math.hypot(g.x, g.y)).toBeLessThanOrEqual(FURTHEST + 1e-9)
    }
  })

  test('grows with distance and keeps its direction', () => {
    expect(gazeTo(50, 0, 240).x).toBeLessThan(gazeTo(200, 0, 240).x)
    const g = gazeTo(30, 40, 240)
    expect(g.y / g.x).toBeCloseTo(4 / 3)
  })

  test('takes nonsense calmly', () => {
    expect(gazeTo(0, 0, 240)).toEqual({ x: 0, y: 0 })
    expect(gazeTo(Number.NaN, 1, 240)).toEqual({ x: 0, y: 0 })
    expect(clampGaze(Infinity, 0)).toEqual({ x: 0, y: 0 })
    expect(Math.hypot(...Object.values(clampGaze(3, 4)))).toBeCloseTo(1)
    expect(clampGaze(0.2, 0.1)).toEqual({ x: 0.2, y: 0.1 })
  })
})

describe('motion', () => {
  test('asleep shuts her eyes and wake opens them with a lift of the head', () => {
    const m = new Motion('neutral', true, seeded())
    expect(m.input.face.shut).toBe(1)
    m.wake()
    advance(m, 0.15)
    expect(m.input.hy).toBeLessThan(-0.05)
    advance(m, 2)
    expect(m.input.face.shut).toBeLessThan(0.01)
    m.sleep()
    advance(m, 3)
    expect(m.input.face.shut).toBeGreaterThan(0.99)
    expect(m.isMoving).toBe(false)
  })

  test('a knock springs back', () => {
    const m = new Motion('neutral', true, seeded())
    m.nudge(1, 0)
    advance(m, 0.1)
    expect(m.input.hx).toBeGreaterThan(0.15)
    advance(m, 2)
    expect(Math.abs(m.input.hx)).toBeLessThan(0.01)
  })

  test('left alone she blinks and wanders; with reduced motion she does not wander or breathe', () => {
    for (const calm of [false, true]) {
      const m = new Motion('neutral', false, seeded())
      m.calm = calm
      let blinks = 0
      let far = 0
      let breaths = 0
      for (let i = 0; i < 60 * 30; i++) {
        m.advance(1 / 60)
        const now = m.input
        if (now.blinkL > 0.5) blinks++
        far = Math.max(far, Math.abs(now.ex))
        breaths = Math.max(breaths, Math.abs(now.breath))
      }
      if (calm) {
        expect(far).toBe(0)
        expect(breaths).toBe(0)
      } else {
        expect(blinks).toBeGreaterThan(5)
        expect(far).toBeGreaterThan(0.05)
        expect(far).toBeLessThan(0.7)
      }
    }
  })
})

/** The head's outline the slow way: the hull of a great many points on its surface. */
function hull(i: SceneInput): Pt[] {
  const c = poseOf(i)
  const pts: Pt[] = []
  for (let a = 0; a <= 600; a++) {
    const v = -Math.cos((a / 600) * Math.PI)
    const r = Math.sqrt(Math.max(0, v >= 0 ? 1 - v * v : 1 - (-v) ** 1.8))
    for (let s = 0; s < 600; s++) {
      const lon = (s / 600) * Math.PI * 2
      const x = RX * r * Math.sin(lon)
      const y = -(v >= 0 ? UP : DOWN) * v - 110
      const z = RZ * r * Math.cos(lon) + (v < 0 ? CHIN_FORWARD * (-v) ** 1.5 : 0)
      const x1 = x * c.cosYaw + z * c.sinYaw
      const z1 = -x * c.sinYaw + z * c.cosYaw
      const y2 = y * c.cosPitch - z1 * c.sinPitch
      const k = 1500 / (1500 - (y * c.sinPitch + z1 * c.cosPitch))
      pts.push([c.jx + (x1 * c.cosRoll - y2 * c.sinRoll) * k, c.jy + (x1 * c.sinRoll + y2 * c.cosRoll) * k])
    }
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const side = (list: Pt[]) => {
    const out: Pt[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out.at(-2)!, out.at(-1)!]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...side(pts), ...side(pts.toReversed())]
}

const toPolygon = (p: Pt, poly: Pt[]) =>
  Math.min(
    ...poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length]!
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
    }),
  )

const input = (x: number, y: number, face = EXPRESSIONS.neutral): SceneInput => ({
  ex: x, ey: y, hx: x, hy: y, bx: 0, by: 0, blinkL: 0, blinkR: 0, face, phase: 0, breath: 0, drift: 0,
})

describe('the head', () => {
  test('the outline is the true one, turned any way', () => {
    for (const [x, y, face] of [
      [0, 0, EXPRESSIONS.neutral], [1, 0, EXPRESSIONS.neutral], [-1, -1, EXPRESSIONS.alert],
      [0.7, 0.7, EXPRESSIONS.asleep], [0, 1, EXPRESSIONS.sad], [0, -1, EXPRESSIONS.surprised],
    ] as const) {
      const truth = hull(input(x, y, face))
      const ours = headOutline(poseOf(input(x, y, face)))
      // Both ways, so neither has a bulge the other lacks. In drawing units; her head is 318 wide.
      expect(Math.max(...ours.map(p => toPolygon(p, truth)))).toBeLessThan(1)
      expect(Math.max(...truth.map(p => toPolygon(p, ours)))).toBeLessThan(1)
    }
  }, 30000)

  test('every mood, blended any way, draws without a broken number', () => {
    for (const a of Object.values(EXPRESSIONS)) {
      for (const t of [-0.1, 0.5, 1.1]) {
        const i = input(1, 1, mixFace(EXPRESSIONS.neutral, a, t))
        // JSON writes a number that isn't one as null.
        const drawn = [headScene(i, poseOf(i)), bodyScene(i, poseOf(i)), motes(i, poseOf(i))]
        expect(JSON.stringify(drawn)).not.toContain('null')
      }
    }
  })
})
