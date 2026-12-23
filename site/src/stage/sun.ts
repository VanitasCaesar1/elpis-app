// Persona as the film's sun. The film leaves her out of the shots where she looks at whoever is there, and the page draws her in her place.
import { Persona } from '../persona/persona.ts'
import type { Fit } from './fit.ts'
import { lerp, out } from './ease.ts'
import { reducesMotion } from '../phone/spring.ts'

/** Her head in her drawing: how far down its middle is, and its height, as shares of the drawing's height. */
const MIDDLE = 0.338, HEAD = 0.368
/** How long she takes to come up. */
const DAWN = 1900
/** A jump for joy and a little one after it: how long each takes, and how high it goes, in heads. */
const JUMPS = [[470, 0.3], [270, 0.07]] as const

type Spot = readonly [number, number]

export class Sun {
  readonly her: Persona
  private readonly host = document.createElement('div')
  private began = 0
  private isUp: boolean
  private jumped = -Infinity

  constructor(stage: HTMLElement, isStill: boolean) {
    this.isUp = isStill
    this.host.className = 'sun'
    this.host.hidden = true
    stage.append(this.host)
    this.her = new Persona(this.host, { bare: true, asleep: !isStill })
  }

  /** Something good has happened. */
  cheer() {
    this.her.mood = 'happy'
    this.her.nudge(0, -1)
    if (!reducesMotion()) this.jumped = performance.now()
  }

  /** `mark` is where the film has her, or null while it doesn't. */
  place(mark: readonly number[] | null, { x, y, w, h }: Fit, time: number) {
    this.host.hidden = !mark
    if (!mark) return
    const [mx, my, tall, ax, ay, bx, by] = mark as [number, number, number, number, number, number, number]
    const high = (tall * h) / HEAD, wide = (high * 1200) / 1260
    const left = x + mx * w - wide / 2
    let top = y + my * h - MIDDLE * high
    if (!this.isUp) {
      this.began ||= time
      const t = Math.min(1, (time - this.began) / DAWN)
      top += lerp(tall * h * 1.25, 0, out(t))
      if (t > 0.55) this.her.wake()
      this.isUp = t === 1
    }
    top -= leap(time - this.jumped) * tall * h
    Object.assign(this.host.style, { width: `${wide}px`, height: `${high}px`, transform: `translate(${left}px,${top}px)` })
    this.host.style.clipPath = above([x + ax * w - left, y + ay * h - top], [x + bx * w - left, y + by * h - top], wide, high)
  }
}

/** How far off the ground she is, so many ms after she jumped. */
function leap(since: number) {
  for (const [long, high] of JUMPS) {
    if (since < 0) return 0
    if (since < long) return 4 * high * (since / long) * (1 - since / long)
    since -= long
  }
  return 0
}

/** What is left of a box on the upper side of the line through two points, as a CSS polygon. */
function above(a: Spot, b: Spot, w: number, h: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const side = ([x, y]: Spot) => dy * (x - a[0]) - dx * (y - a[1])
  const box: Spot[] = [[0, 0], [w, 0], [w, h], [0, h]]
  const kept = box.flatMap((p, i): Spot[] => {
    const q = box[(i + 1) % 4]!, s = side(p), t = side(q)
    const cut: Spot[] = s * t < 0 ? [[p[0] + ((q[0] - p[0]) * s) / (s - t), p[1] + ((q[1] - p[1]) * s) / (s - t)]] : []
    return s >= 0 ? [p, ...cut] : cut
  })
  return `polygon(${kept.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join()})`
}
