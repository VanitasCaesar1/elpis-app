// Scrolls the page by itself, at the speed the film was made for. A hand on the page takes it back at once.
import { clamp } from './ease.ts'

const TAKES = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
/** A finger that only rests on a mouse also turns the wheel, by less than this. */
const REST = 4
/** Nor is a key that is still down from what set the page going a hand on it. */
const isIdle = (e: Event) => (e instanceof WheelEvent ? Math.abs(e.deltaY) < REST : e instanceof KeyboardEvent && e.repeat)

export class Ride {
  private frame = 0
  private done: ((arrived: boolean) => void) | null = null
  /** How many times a hand has taken the page. */
  hands = 0

  constructor() {
    for (const name of TAKES) addEventListener(name, e => { if (!isIdle(e)) this.take() }, { passive: true, capture: true })
  }

  get isOn() { return this.done !== null }

  /** The visitor wants the page for something else. */
  take() {
    this.hands++
    this.stop()
  }

  /** `place` says where the page is with that share of the way left. It is asked on every frame, since in a turned phone or another window it is elsewhere. Says whether it got there. */
  to(place: (left: number) => number, ms: number, ease: (t: number) => number): Promise<boolean> {
    this.stop()
    return new Promise(done => {
      this.done = done
      let began = 0
      const step = (now: number) => {
        began ||= now
        const t = clamp((now - began) / ms)
        scrollTo({ top: place(1 - ease(t)), behavior: 'instant' })
        if (t < 1) this.frame = requestAnimationFrame(step)
        else this.end(true)
      }
      this.frame = requestAnimationFrame(step)
    })
  }

  private stop() { if (this.done) this.end(false) }

  private end(arrived: boolean) {
    cancelAnimationFrame(this.frame)
    const { done } = this
    this.done = null
    done?.(arrived)
  }
}
