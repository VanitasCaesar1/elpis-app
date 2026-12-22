export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * A value that moves by itself and never bounces past where it is going. A new target, or a finger
 * letting go, only changes the target and the speed, so it can be caught and turned at any moment.
 */
export class Spring {
  x: number
  to: number
  v = 0
  private w = 1

  /** `seconds` is about how long it takes to arrive. */
  constructor(x: number, seconds: number) {
    this.x = this.to = x
    this.setPace(seconds)
  }

  setPace(seconds: number) { this.w = (2 * Math.PI) / seconds }

  set(x: number) {
    this.x = this.to = x
    this.v = 0
  }

  step(dt: number) {
    const a = this.w * this.w * (this.to - this.x) - 2 * this.w * this.v
    this.v += a * dt
    this.x += this.v * dt
  }

  get isStill() {
    return Math.abs(this.to - this.x) < 0.0004 && Math.abs(this.v) < 0.004
  }

  rest() {
    if (!this.isStill) return false
    this.x = this.to
    this.v = 0
    return true
  }
}

/** A smooth line through a few points that never goes past any of them. */
export function curve(xs: readonly number[], ys: readonly number[]) {
  const n = xs.length
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!))
  const m = ys.map((_, i) => {
    if (i === 0) return d[0]!
    if (i === n - 1) return d[n - 2]!
    return d[i - 1]! * d[i]! <= 0 ? 0 : 2 / (1 / d[i - 1]! + 1 / d[i]!)
  })
  return (x: number) => {
    let i = 0
    while (i < n - 2 && x > xs[i + 1]!) i++
    const h = xs[i + 1]! - xs[i]!
    const t = clamp((x - xs[i]!) / h), t2 = t * t, t3 = t2 * t
    return ys[i]! * (2 * t3 - 3 * t2 + 1) + m[i]! * h * (t3 - 2 * t2 + t)
      + ys[i + 1]! * (3 * t2 - 2 * t3) + m[i + 1]! * h * (t3 - t2)
  }
}

/** Runs `frame` on every screen refresh until it returns false. `dt` is in seconds. */
export class Loop {
  private id: number | null = null
  private then = 0

  constructor(private readonly frame: (dt: number) => boolean) {}

  wake() {
    if (this.id !== null) return
    this.then = 0
    this.id = requestAnimationFrame(this.tick)
  }

  stop() {
    if (this.id !== null) cancelAnimationFrame(this.id)
    this.id = null
  }

  private readonly tick = (now: number) => {
    this.id = null
    // The first frame has no frame before it, so it moves by one refresh rather than not at all.
    const dt = this.then === 0 ? 1 / 120 : clamp((now - this.then) / 1000, 0, 0.05)
    this.then = now
    if (this.frame(dt) && this.id === null) this.id = requestAnimationFrame(this.tick)
  }
}

/** Steps springs in slices small enough that a dropped frame can't throw them off. */
export function advance(springs: readonly Spring[], dt: number, after?: () => void) {
  for (let left = dt; left > 0; left -= 0.004) {
    const h = Math.min(0.004, left)
    for (const s of springs) s.step(h)
    after?.()
  }
}
