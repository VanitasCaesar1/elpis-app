// Ported from the app's `src/stage/spring.ts`.
export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))

export const reducesMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** A value that moves by itself and never bounces past where it is going. */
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

  rest() {
    if (Math.abs(this.to - this.x) >= 0.0004 || Math.abs(this.v) >= 0.004) return false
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

/** Steps springs on each screen refresh, then draws, until all are still. */
export function animator(springs: readonly Spring[], draw: () => void) {
  let frame = 0, then = 0
  const tick = (now: number) => {
    let left = then ? clamp((now - then) / 1000, 0, 0.05) : 1 / 120
    then = now
    for (; left > 0; left -= 0.004) for (const s of springs) s.step(Math.min(0.004, left))
    let isStill = true
    for (const s of springs) if (!s.rest()) isStill = false
    draw()
    frame = isStill ? 0 : requestAnimationFrame(tick)
  }
  return () => {
    if (reducesMotion()) {
      for (const s of springs) s.set(s.to)
      draw()
    } else if (!frame) {
      then = 0
      frame = requestAnimationFrame(tick)
    }
  }
}
