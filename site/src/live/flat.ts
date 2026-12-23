// The phone for a browser that can't draw in depth: the same picture in a plain frame, where the other would be.
import type { Quad } from '../phone/homography.ts'
import type { Held, Stand } from './scene.ts'
import { BODY, SCREEN } from './size.ts'
import { WORLDS, type WorldId } from './worlds.ts'

export class Flat implements Stand {
  readonly el = document.createElement('div')
  onFrame: () => void = () => {}
  onLost: () => void = () => {}
  world: WorldId = 'start'
  isHeld = false
  readonly canTurn = false
  readonly isFacing = true
  readonly isSettled = true
  private readonly glass = document.createElement('img')
  private w = 1
  private h = 1
  private held: Held = { x: 0, y: 0, tall: 700, rx: 0, ry: 0, rz: 0 }

  constructor() {
    this.el.className = 'flat'
    this.glass.alt = ''
    this.el.append(this.glass)
    this.wear('start')
  }

  resize(w: number, h: number) { this.w = w; this.h = h; this.lay() }
  hold(held: Held) { this.held = held; this.lay() }
  turnInto(world: WorldId) { this.wear(world) }
  wear(world: WorldId) {
    this.world = world
    this.glass.src = `/screens/${WORLDS[world].picture}.webp`
    this.el.style.setProperty('--metal', WORLDS[world].metal)
    requestAnimationFrame(() => this.onFrame())
  }

  quad(): Quad {
    const { x, y, tall } = this.held, s = tall / BODY.h, w = (SCREEN.w * s) / 2, h = (SCREEN.h * s) / 2, cx = this.w / 2 + x, cy = this.h / 2 - y
    return [{ x: cx - w, y: cy - h }, { x: cx + w, y: cy - h }, { x: cx + w, y: cy + h }, { x: cx - w, y: cy + h }]
  }

  private lay() {
    const [a, , c] = this.quad()
    Object.assign(this.el.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${c.x - a.x}px`, height: `${c.y - a.y}px` })
    this.onFrame()
  }

  scatter() {}
  push() {}
  drag() {}
  letGo() {}
  point() {}
  unpoint() {}
  run() {}
  async warm() {}
}
