// What moves Persona, with no DOM: springs, blinks, wandering eyes, breathing.

import { EXPRESSIONS, mixFace, type FacePose, type Mood } from './faces.ts'
import type { SceneInput } from './scene.ts'

export interface Spring {
  x: number
  v: number
}

export interface SpringConfig {
  stiffness: number
  damping: number
}

/** The eyes arrive first, the head a beat behind, the body last. */
export const SPRINGS = {
  eyes: { stiffness: 520, damping: 34 },
  head: { stiffness: 170, damping: 19 },
  body: { stiffness: 60, damping: 11 },
  face: { stiffness: 230, damping: 21 },
  doze: { stiffness: 40, damping: 13 },
} as const

export const STEP = 1 / 240

/** `calm` takes the overshoot out: the damping becomes critical. */
export function stepSpring(s: Spring, to: number, c: SpringConfig, calm = false, dt = STEP): void {
  const damping = calm ? 2 * Math.sqrt(c.stiffness) : c.damping
  s.v += (c.stiffness * (to - s.x) - damping * s.v) * dt
  s.x += s.v * dt
}

const isSettled = (s: Spring, to: number): boolean => Math.abs(s.x - to) < 0.002 && Math.abs(s.v) < 0.02

export interface Point {
  x: number
  y: number
}

/** Short of a full look, where the far eye would be a sliver on the edge of her face. */
export const FURTHEST = 0.8

/** A point `dx, dy` pixels from her eyes, as a gaze no longer than FURTHEST. `reach` pixels away is most of the way there. */
export function gazeTo(dx: number, dy: number, reach: number): Point {
  const far = Math.hypot(dx, dy)
  if (!Number.isFinite(far) || far === 0) return { x: 0, y: 0 }
  const k = (FURTHEST * Math.tanh(far / Math.max(1, reach))) / far
  return { x: dx * k, y: dy * k }
}

export function clampGaze(x: number, y: number): Point {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 }
  const k = 1 / Math.max(1, Math.hypot(x, y))
  return { x: x * k, y: y * k }
}

const spring = (x = 0): Spring => ({ x, v: 0 })

const BLINK_SHUT = 0.07
const BLINK_OPEN = 0.12
const WINK_SHUT = 0.09
const WINK_HOLD = 0.16
const WINK_OPEN = 0.16

/** How shut a lid is, `since` seconds after it started to close. */
function lid(since: number, shut: number, hold: number, open: number): number {
  if (since < 0 || since > shut + hold + open) return 0
  if (since < shut) return since / shut
  return Math.min(1, 1 - (since - shut - hold) / open)
}

export class Motion {
  /** Reduced motion: no overshoot, wandering, breathing or knocks. */
  calm = false
  private readonly random: () => number
  private readonly aim: Point = { x: 0, y: 0 }
  private readonly ex = spring()
  private readonly ey = spring()
  private readonly hx = spring()
  private readonly hy = spring()
  private readonly bx = spring()
  private readonly by = spring()
  private readonly blend = spring(1)
  private readonly doze: Spring
  private isAsleep: boolean
  private from: FacePose
  private to: FacePose
  private time = 0
  private pending = 0
  private phase = 0
  private breath = 0.5
  private drift = 0
  private glance = { x: 0, y: 0, follow: 0, ends: 0, next: 2.5 }
  private blinkAt = -1
  private nextBlink: number
  private winkAt = -1

  constructor(mood: Mood = 'neutral', asleep = false, random: () => number = Math.random) {
    this.random = random
    this.from = this.to = EXPRESSIONS[mood]
    this.isAsleep = asleep
    this.doze = spring(asleep ? 1 : 0)
    this.nextBlink = 1 + random() * 3
  }

  setMood(mood: Mood): void {
    this.from = mixFace(this.from, this.to, this.blend.x)
    this.to = EXPRESSIONS[mood]
    this.blend.x = 0
    this.blend.v = 0
  }

  look(x: number, y: number): void {
    const moved = Math.hypot(x - this.aim.x, y - this.aim.y)
    if (moved < 0.005) return
    this.aim.x = x
    this.aim.y = y
    // A new place to look ends any wandering; a big jump comes with a blink, as it does in people.
    this.holdStill()
    if (moved > 0.9) this.blink()
  }

  rest(): void {
    this.look(0, 0)
  }

  private holdStill(): void {
    this.glance = { x: 0, y: 0, follow: 0, ends: 0, next: this.time + 2.2 + this.random() * 1.5 }
  }

  blink(): void {
    if (!this.isAsleep && this.time - this.blinkAt > 0.5) this.blinkAt = this.time
  }

  wink(): void {
    if (!this.isAsleep) this.winkAt = this.time
  }

  nudge(x: number, y: number): void {
    if (this.calm) return
    const k = clampGaze(x, y)
    this.hx.v += k.x * 6
    this.hy.v += k.y * 6
    this.by.v += k.y * 3
  }

  sleep(): void {
    this.isAsleep = true
    this.blinkAt = this.winkAt = -1
    this.holdStill()
  }

  wake(): void {
    if (!this.isAsleep) return
    this.isAsleep = false
    this.nextBlink = this.time + 0.9
    this.holdStill()
    if (!this.calm) this.hy.v -= 3.2
  }

  advance(dt: number): void {
    // A long stall is not replayed.
    this.pending += Math.min(Math.max(0, dt), 0.1)
    while (this.pending >= STEP - 1e-9) {
      this.pending -= STEP
      this.step()
    }
  }

  private step(): void {
    this.time += STEP
    const calm = this.calm
    const dozing = this.isAsleep ? 1 : 0
    stepSpring(this.doze, dozing, this.isAsleep ? SPRINGS.doze : SPRINGS.face, calm || this.isAsleep)
    stepSpring(this.blend, 1, SPRINGS.face, calm)
    this.wander()
    const g = this.glance
    const x = this.isAsleep ? 0 : this.aim.x
    const y = this.isAsleep ? 0 : this.aim.y
    stepSpring(this.ex, x + g.x, SPRINGS.eyes, calm)
    stepSpring(this.ey, y + g.y, SPRINGS.eyes, calm)
    stepSpring(this.hx, x + g.x * g.follow, SPRINGS.head, calm)
    stepSpring(this.hy, y + g.y * g.follow, SPRINGS.head, calm)
    stepSpring(this.bx, x, SPRINGS.body, calm)
    stepSpring(this.by, y, SPRINGS.body, calm)
    if (calm) return
    const face = this.face()
    if (face.pulse > 0.001) this.phase = (this.phase + STEP * face.rate) % 1000
    // One way in or out takes 3 s awake, 4.5 asleep.
    this.breath = (this.breath + STEP / (this.isAsleep ? 4.5 : 3)) % 2
    this.drift = (this.drift + STEP * (this.isAsleep ? 0.5 : 1)) % 100000
    if (!this.isAsleep && this.time >= this.nextBlink) {
      this.blink()
      // Uneven gaps, and now and then two close together.
      const isDouble = this.nextBlink - this.blinkAt < 0.1 && this.random() < 0.18
      this.nextBlink = this.time + (isDouble ? 0.55 : 1.8 + this.random() * 4)
    }
  }

  private wander(): void {
    const g = this.glance
    if (this.calm || this.isAsleep) {
      g.x = g.y = g.follow = 0
    } else if (g.ends > 0) {
      if (this.time < g.ends) return
      this.holdStill()
      this.glance.next = this.time + 1.2 + this.random() * 2.8
    } else if (this.time >= g.next) {
      const isAway = this.random() < 0.28
      const side = this.random() < 0.5 ? -1 : 1
      g.x = side * (isAway ? 0.5 : 0.16) * (0.6 + 0.4 * this.random())
      g.y = isAway ? -0.2 * this.random() : (this.random() * 2 - 1) * 0.1
      g.follow = isAway ? 0.35 : 0
      g.ends = this.time + 0.6 + this.random() * (isAway ? 1 : 0.6)
      if (isAway) this.blink()
    }
  }

  private face(): FacePose {
    const face = mixFace(this.from, this.to, this.blend.x)
    return this.doze.x > 0.001 ? mixFace(face, EXPRESSIONS.asleep, Math.min(1, this.doze.x)) : face
  }

  /** Whether something is moving fast enough to need every frame. Otherwise she only breathes. */
  get isMoving(): boolean {
    const g = this.glance
    const x = this.isAsleep ? 0 : this.aim.x
    const y = this.isAsleep ? 0 : this.aim.y
    const face = this.to
    const isLively = !this.calm && !this.isAsleep && (face.pulse * face.rate > 0.1 || face.orbit > 0 || face.ping > 0 || face.shake > 0)
    return (
      isLively ||
      (this.blinkAt >= 0 && this.time - this.blinkAt < BLINK_SHUT + BLINK_OPEN + 0.05) ||
      (this.winkAt >= 0 && this.time - this.winkAt < WINK_SHUT + WINK_HOLD + WINK_OPEN + 0.05) ||
      !isSettled(this.blend, 1) ||
      !isSettled(this.doze, this.isAsleep ? 1 : 0) ||
      !isSettled(this.ex, x + g.x) ||
      !isSettled(this.ey, y + g.y) ||
      !isSettled(this.hx, x + g.x * g.follow) ||
      !isSettled(this.hy, y + g.y * g.follow) ||
      !isSettled(this.bx, x) ||
      !isSettled(this.by, y)
    )
  }

  get input(): SceneInput {
    const blink = this.blinkAt < 0 ? 0 : lid(this.time - this.blinkAt, BLINK_SHUT, 0, BLINK_OPEN)
    const wink = this.winkAt < 0 ? 0 : lid(this.time - this.winkAt, WINK_SHUT, WINK_HOLD, WINK_OPEN)
    return {
      ex: this.ex.x,
      ey: this.ey.x,
      hx: this.hx.x,
      hy: this.hy.x,
      bx: this.bx.x,
      by: this.by.x,
      blinkL: blink,
      blinkR: Math.max(blink, wink),
      face: this.face(),
      phase: this.phase,
      breath: this.calm ? 0 : -Math.cos(this.breath * Math.PI),
      drift: this.calm ? 0 : this.drift,
    }
  }
}
