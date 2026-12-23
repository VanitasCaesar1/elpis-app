// On a phone, a tap brings the app in the picture up to the visitor: its four corners spring from where the film has them to the whole screen.
import { laid, type Quad } from '../phone/homography.ts'
import { reducesMotion, Spring } from '../phone/spring.ts'
import type { Held } from './held.ts'

const WIDTH = 390, HEIGHT = 844

export class CloseUp {
  held: Held | null = null
  private readonly shade = document.createElement('div')
  private readonly close = document.createElement('button')
  private readonly springs = Array.from({ length: 8 }, () => new Spring(0, 0.5))
  /** The top of the phone, to pull it away by. */
  private readonly pull = document.createElement('div')
  private frame = 0
  private then = 0
  private isLeaving = false

  constructor(private readonly stage: HTMLElement) {
    this.shade.className = 'shade'
    this.close.type = 'button'
    this.close.className = 'close'
    this.close.setAttribute('aria-label', 'Put the phone back')
    this.close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>'
    this.close.addEventListener('click', () => this.leave())
    this.pull.className = 'pull'
    this.pulls()
    this.shade.addEventListener('click', () => this.leave())
    this.shade.addEventListener('touchmove', e => e.preventDefault(), { passive: false })
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && this.isOn) this.leave() })
    stage.append(this.shade, this.close)
  }

  get isOn() { return this.held !== null }

  open(held: Held) {
    if (this.held || !held.quad || !held.isShown) return
    this.held = held
    this.isLeaving = false
    held.quad.flatMap(p => [p.x, p.y]).forEach((v, i) => this.springs[i]!.set(v))
    held.host.classList.add('is-close')
    held.host.append(this.pull)
    held.cover.hidden = true
    this.stage.classList.add('is-close')
    document.documentElement.classList.add('is-held')
    this.rest(true)
    this.fit()
    this.close.focus({ preventScroll: true })
  }

  /** The whole screen, or as much of it as a phone's shape allows. Pulled down by `y`, it gives way and gets smaller. */
  fit(y = 0) {
    const [box, bottom] = this.box(y)
    this.aim([{ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, { x: box.x + box.w, y: bottom }, { x: box.x, y: bottom }], y ? 0 : 0.52)
  }

  private box(pulled: number) {
    // The stage goes on behind the browser's own bars. The phone has to be clear of them.
    const W = this.stage.clientWidth, H = Math.min(this.stage.clientHeight, innerHeight), s = Math.min(W / WIDTH, (H - 12) / HEIGHT) * (1 - 0.24 * Math.min(1, Math.max(0, pulled) / H))
    const w = WIDTH * s, h = HEIGHT * s, x = (W - w) / 2, y = Math.max(0, (H - h) / 2 * (1 - pulled / H)) + pulled
    return [{ x, y, w }, y + h] as const
  }

  /** Follows the finger that has it by the top, and lets go of it past a third of the way or when it is thrown. */
  private pulls() {
    let from = 0, was = 0, then = 0, speed = 0, id = -1
    this.pull.addEventListener('pointerdown', e => {
      if (this.isLeaving) return
      id = e.pointerId
      this.pull.setPointerCapture(id)
      from = was = e.clientY
      then = e.timeStamp
      speed = 0
    })
    this.pull.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return
      const dt = Math.max(1, e.timeStamp - then), y = e.clientY - from
      speed = 0.6 * ((e.clientY - was) / dt) + 0.4 * speed
      was = e.clientY
      then = e.timeStamp
      this.fit(y > 0 ? y : y * 0.18 || 0.01)
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = -1
      const y = e.clientY - from
      if (e.type === 'pointerup' && (y > innerHeight * 0.3 || (y > 24 && speed > 0.55))) this.leave()
      else this.fit()
    }
    this.pull.addEventListener('pointerup', end)
    this.pull.addEventListener('pointercancel', end)
  }

  private leave() {
    const { held } = this
    if (!held || this.isLeaving) return
    this.isLeaving = true
    this.stage.classList.remove('is-close')
    this.aim(held.quad!, 0.36)
    // What is written round it is back before it has landed.
    setTimeout(() => document.documentElement.classList.remove('is-held'), 150)
  }

  /** Puts it back at once, for when the page goes somewhere else. */
  drop() {
    const { held } = this
    if (!held) return
    cancelAnimationFrame(this.frame)
    this.stage.classList.remove('is-close')
    document.documentElement.classList.remove('is-held')
    held.lay(held.quad!)
    this.done()
  }

  private aim(quad: Quad, seconds: number) {
    quad.flatMap(p => [p.x, p.y]).forEach((v, i) => {
      // The near corners lead a little, so it swings as it comes.
      if (seconds) this.springs[i]!.setPace(seconds * (i < 4 ? 1.12 : 1))
      this.springs[i]!.to = v
      if (!seconds || reducesMotion()) this.springs[i]!.set(v)
    })
    this.then = 0
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(this.step)
  }

  private readonly step = (now: number) => {
    const dt = this.then ? Math.min(0.05, (now - this.then) / 1000) : 1 / 120
    this.then = now
    for (const s of this.springs) s.step(dt)
    // These move over pixels: still is within a fraction of one.
    const isStill = this.springs.every(s => Math.abs(s.to - s.x) < 0.25 && Math.abs(s.v) < 8)
    if (isStill) for (const s of this.springs) s.set(s.to)
    const at = (i: number) => ({ x: this.springs[i]!.x, y: this.springs[i + 1]!.x })
    this.held!.host.style.transform = laid([at(0), at(2), at(4), at(6)], WIDTH, HEIGHT)
    if (!isStill) this.frame = requestAnimationFrame(this.step)
    else if (this.isLeaving) this.done()
  }

  private done() {
    const held = this.held!
    held.host.classList.remove('is-close')
    held.cover.hidden = false
    held.cover.focus({ preventScroll: true })
    this.pull.remove()
    this.rest(false)
    this.held = null
  }

  /** Everything else is out of reach while the phone is close. */
  private rest(isInert: boolean) {
    for (const el of document.querySelectorAll<HTMLElement>('header, .beat, .over, footer')) el.inert = isInert
    for (const el of this.stage.querySelectorAll<HTMLElement>('.glass:not(.is-close)')) el.inert = isInert
  }
}
