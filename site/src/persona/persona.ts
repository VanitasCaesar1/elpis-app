// Persona, live on the page. Her host gives the size: a positioned box 1200 wide to 1260 high. The middle of
// her head is at (50%, 37.3%) of it and her head is 36.1% of its height.

import type { Mood } from './faces.ts'
import { clampGaze, gazeTo, Motion } from './motion.ts'
import { createDrawing, DRAWING, type Drawing, type DrawingOptions } from './paint.ts'
import { DOWN, EYE_CENTRE, UP } from './scene.ts'

export type { Mood }

export interface PersonaOptions extends DrawingOptions {
  mood?: Mood
  /** Eyes closed until wake(). */
  asleep?: boolean
}

/** Frames a second while she only breathes. */
const QUIET = 24

// One loop for every Persona on the page, running only while one of them is on screen.
const onScreen = new Set<Persona>()
let frame = 0
let last = 0

function tick(now: number): void {
  const dt = (now - last) / 1000
  last = now
  for (const persona of onScreen) persona.frame(dt, now)
  frame = onScreen.size ? requestAnimationFrame(tick) : 0
}

function run(): void {
  const isWanted = onScreen.size > 0 && !document.hidden
  if (isWanted && !frame) {
    last = performance.now()
    frame = requestAnimationFrame(tick)
  } else if (!isWanted && frame) {
    cancelAnimationFrame(frame)
    frame = 0
  }
}

let isListening = false

export class Persona {
  readonly el: HTMLCanvasElement
  private readonly host: HTMLElement
  private readonly drawing: Drawing
  private readonly motion: Motion
  private readonly calm: MediaQueryList
  private readonly observer: IntersectionObserver
  private readonly sizer: ResizeObserver
  private current: Mood
  private drawnAt = 0

  constructor(host: HTMLElement, options: PersonaOptions = {}) {
    this.host = host
    this.current = options.mood ?? 'neutral'
    this.motion = new Motion(this.current, options.asleep)
    this.calm = matchMedia('(prefers-reduced-motion: reduce)')
    this.motion.calm = this.calm.matches
    this.drawing = createDrawing(options)
    this.el = this.drawing.el
    host.append(this.el)
    this.sizer = new ResizeObserver(() => this.drawing.resize(host.clientWidth, host.clientHeight))
    this.sizer.observe(host)
    this.drawing.resize(host.clientWidth, host.clientHeight)
    this.drawing.paint(this.motion.input)
    this.observer = new IntersectionObserver(entries => {
      if (entries.at(-1)?.isIntersecting) onScreen.add(this)
      else onScreen.delete(this)
      run()
    })
    this.observer.observe(host)
    if (!isListening) {
      isListening = true
      document.addEventListener('visibilitychange', run)
    }
  }

  get mood(): Mood {
    return this.current
  }

  set mood(mood: Mood) {
    if (mood === this.current) return
    this.current = mood
    this.motion.setMood(mood)
  }

  /** Called by the shared loop. */
  frame(dt: number, now: number): void {
    // On screen, but on a phone that is hidden.
    if (this.host.checkVisibility?.({ visibilityProperty: true }) === false) return
    this.motion.calm = this.calm.matches
    this.motion.advance(dt)
    // Moving: every frame. Only breathing: a few will do.
    if (!this.motion.isMoving && now - this.drawnAt < 1000 / QUIET - 4) return
    this.drawnAt = now
    this.drawing.paint(this.motion.input)
  }

  lookAt(clientX: number, clientY: number): void {
    const box = this.host.getBoundingClientRect()
    const scale = box.height / DRAWING.height
    if (!scale) return
    const x = box.left + (EYE_CENTRE[0] - DRAWING.x) * scale
    const y = box.top + (EYE_CENTRE[1] - DRAWING.y) * scale
    const gaze = gazeTo(clientX - x, clientY - y, Math.max(200, (UP + DOWN) * scale))
    this.motion.look(gaze.x, gaze.y)
  }

  lookBy(x: number, y: number): void {
    const gaze = clampGaze(x, y)
    this.motion.look(gaze.x, gaze.y)
  }

  rest(): void {
    this.motion.rest()
  }

  blink(): void {
    this.motion.blink()
  }

  wink(): void {
    this.motion.wink()
  }

  nudge(x: number, y: number): void {
    this.motion.nudge(x, y)
  }

  wake(): void {
    this.motion.wake()
  }

  sleep(): void {
    this.motion.sleep()
  }

  destroy(): void {
    this.observer.disconnect()
    this.sizer.disconnect()
    onScreen.delete(this)
    run()
    this.el.remove()
  }
}
