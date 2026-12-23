// The colour that runs out over the page, and when it gets to a place.
const LASTS = 900, X = [0.3, 0.2], Y = [0.7, 1]
const curve = ([a, b]: number[], u: number) => 3 * a! * u * (1 - u) ** 2 + 3 * b! * u * u * (1 - u) + u ** 3
/** The easing as it is seen: how far it has got, by how much of its time is gone. */
const PATH = Array.from({ length: 65 }, (_, i) => [curve(X, i / 64), curve(Y, i / 64)] as const)
const EASING = `cubic-bezier(${X[0]}, ${Y[0]}, ${X[1]}, ${Y[1]})`

export class Wave {
  /** How far it goes, in px: everywhere in the window. */
  private readonly far: number
  private readonly run: Animation

  constructor(readonly el: HTMLElement, readonly x: number, readonly y: number, w: number, h: number) {
    this.far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 20
    this.run = this.open(el, 0, 0)
  }

  get finished() { return this.run.finished }

  /** How far out it is now, as it is drawn. It is late when the page is busy, so nothing may count from when it was asked for. */
  get radius() {
    const t = Number(this.run.currentTime ?? LASTS) / LASTS
    if (t >= 1 || this.run.playState === 'finished') return Infinity
    const k = PATH.findIndex(p => p[0] >= t), [x1, y1] = PATH[Math.max(1, k)]!, [x0, y0] = PATH[Math.max(1, k) - 1]!
    return this.far * (y0 + ((y1 - y0) * (t - x0)) / (x1 - x0))
  }

  /** Something at `left`, `top` in the window is uncovered as the wave goes over it. */
  open(el: HTMLElement, left: number, top: number) {
    const at = `at ${this.x - left}px ${this.y - top}px`
    return el.animate({ clipPath: [`circle(0px ${at})`, `circle(${this.far}px ${at})`] }, { duration: LASTS, easing: EASING, fill: this.el === el ? 'forwards' : 'none' })
  }

  /** And something that was there is taken by it. */
  close(el: HTMLElement, left: number, top: number, then: () => void) {
    const step = () => {
      const r = this.radius
      if (r === Infinity) return then()
      el.style.maskImage = `radial-gradient(circle at ${this.x - left}px ${this.y - top}px, #0000 ${r - 0.5}px, #000 ${r + 0.5}px)`
      requestAnimationFrame(step)
    }
    step()
  }

  /** How many ms after it began it gets to a point. */
  reaches(x: number, y: number) {
    const part = Math.hypot(x - this.x, y - this.y) / this.far
    return LASTS * (PATH.find(p => p[1] >= part)?.[0] ?? 1)
  }
}
