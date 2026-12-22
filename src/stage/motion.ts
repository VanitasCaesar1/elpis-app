import type { FaceRef } from 'app-face'
import type { LooseView, PressView } from 'app-kit'
import type { ViewRef } from 'nitro-ui-renderer'
import { fromPoints, screen, u } from '../theme'
import { advance, clamp, curve, lerp, Loop, Spring } from './spring'

/** Where the dock is on its way from a square under the face to a bar for typing. Five frames, from tabcn's pip bar. */
const STEPS = [0, 0.26, 0.5, 0.7, 1]
const X = curve(STEPS, [310, 268, 170, 14, 14])
/** Measured up from the bottom edge, so it holds on every height of phone. */
const UP = curve(STEPS, [82, 68, 12, -16, 74])
const W = curve(STEPS, [66, 108, 206, 362, 362])
const H = curve(STEPS, [66, 50, 12, 58, 58])
const R = curve(STEPS, [33, 25, 6, 29, 29])
/** How far the face has ducked behind the bar while it slips along the edge. */
const DUCK = curve([0, 0.12, 0.46, 0.72, 1], [0, 0.04, 1, 1, 0])

const GAP = 14
const TABS = 288
/** How far the big figure's square hangs below its frame. */
const SINK = 26
/** How far in from the edges the app's name sits, in line with the small app above it. */
export const SIDE = 74

/** What one of the person's apps looks like to the stage. */
export interface CardViews {
  card: LooseView | null
  tabs: LooseView | null
  tabsClip: LooseView | null
  tabsInside: ViewRef | null
  /** Nothing in it yet, so no tab bar. */
  isBlank: boolean
}

export interface StageViews {
  root: ViewRef | null
  dock: LooseView | null
  warmClip: LooseView | null
  warm: ViewRef | null
  say: ViewRef | null
  facePress: PressView | null
  face: FaceRef | null
  thread: LooseView | null
  scroll: LooseView | null
  grab: LooseView | null
  below: LooseView | null
  ideas: LooseView | null
  over: LooseView | null
  hands: LooseView | null
  /** The shadow under an app that is held up. */
  shadow: LooseView | null
}

/** Where a small app is, in the 390 point phone's points: its middle, its size against the screen, and its own corners. */
interface Spot { x: number; y: number; s: number; r: number; opacity: number }

/** What the stage needs to know about the chat to lay things out around it. */
export interface Scene {
  cards(): readonly CardViews[]
  current(): number
  hasTalk(): boolean
  hasIdeas(): boolean
  /** The newest message and the scroll view it is in. */
  pin(top: number): void
}

/**
 * Moves everything. `bar` walks the dock through its five frames, `size` is how big the apps are,
 * `tabs` unfolds the tab bar, `which` is the app in the middle, `glow` is how far Persona's colour
 * runs along the bar, `hero` is how much the face fills the first screens, `cast` is its part there: 0 to say
 * hello, 1 to have things fall on it. `press` is a finger on the face.
 */
export class Motion {
  readonly bar = new Spring(0, 0.62)
  readonly size = new Spring(1, 0.46)
  readonly tabs = new Spring(1, 0.26)
  readonly glow = new Spring(0, 0.55)
  readonly which = new Spring(0, 0.42)
  readonly hero = new Spring(0, 0.62)
  readonly press = new Spring(0, 0.16)
  readonly cast = new Spring(0, 0.62)
  /** How far the app has come from where it was to where `held` says it goes, and Persona from big to small under it. */
  readonly carry = new Spring(1, 0.56)
  readonly room = new Spring(0, 0.62)
  /** What a ball does to the app it lands on. */
  private readonly dip = new Spring(0, 0.34)
  /** The app is held up on Persona's head, or on its way from there to its place or out of sight. */
  held: { from: Spot; to: 'up' | 'home' | 'gone' } | null = null
  private last: Spot = { x: 195, y: 422, s: 1, r: 0, opacity: 1 }
  private readonly all = [this.bar, this.size, this.tabs, this.glow, this.which, this.hero, this.press, this.cast, this.carry, this.room, this.dip]

  readonly views: StageViews = {
    root: null, dock: null, warmClip: null, warm: null, say: null, facePress: null, face: null,
    thread: null, scroll: null, grab: null, below: null, ideas: null, over: null, hands: null, shadow: null,
  }

  /** Zoomed out, with the chat showing. */
  isOut = false
  reduces = false
  /** The size the app shrinks to once the bar has slipped off the edge. */
  private zoom: number | null = null
  /** How far the keyboard pushes things up, and whether it is there for us. */
  private lift = 0
  private rise = 0
  isTyping = false
  private readonly loop = new Loop(dt => this.frame(dt))
  private readonly also = new Set<(dt: number) => boolean>()
  private scene: Scene | null = null

  attach(scene: Scene) { this.scene = scene }

  /** The figure's square while things fall on it, and while it holds an app up. */
  standing(isHolding: boolean) {
    const size = isHolding ? clamp(screen.tall * 0.345, 232, 300) : clamp(screen.tall - 424, 260, 420)
    return { size, top: screen.tall - size + SINK }
  }

  /** The place for an app on Persona's head, under one line of words. */
  get perch() {
    const { size, top } = this.standing(true)
    // Its lower edge is a little behind the top of the head.
    const from = screen.top + 116, to = top + size * 0.034 + 9
    const s = Math.min(0.52, (to - from) / screen.tall)
    const width = 390 * s, height = screen.tall * s
    return { left: 195 - width / 2, top: to - height, width, height, s }
  }

  /** Persona takes the app and holds it up. It grows out of `from`, in real points. */
  hold(from: { x: number; y: number; width: number; height: number } | null) {
    const { left, top, width, height } = this.perch
    const a = from ?? { x: u(left + width / 2) - 20, y: u(top + height) - 40, width: 40, height: 40 }
    const spot = { x: fromPoints(a.x + a.width / 2), y: fromPoints(a.y + a.height / 2), s: fromPoints(a.height) / screen.tall, r: 195, opacity: 1 }
    this.move('up', spot)
    this.go(this.room, 1)
  }

  /** It lets go of the app, which goes to where it would be otherwise, or away. */
  letGo(to: 'home' | 'gone') {
    if (!this.held || this.held.to === to) return
    this.move(to, this.last)
    if (to === 'gone') this.go(this.room, 0)
  }

  private move(to: 'up' | 'home' | 'gone', from: Spot) {
    this.held = { from: { ...from }, to }
    this.carry.set(0)
    this.go(this.carry, 1)
  }

  /** Something fell on the app it holds up. */
  dent(force: number) {
    if (this.held?.to !== 'up' || this.reduces) return
    this.dip.v += force * 190
    this.wake()
  }

  // Where the bottom of the small app rests. The dock sits a little higher above a home bar.

  private get low() { return screen.bottom > 0 ? 6 : 0 }
  private get top() { return Math.max(14, screen.top + 1) }
  private scaleFor(bottom: number) { return (bottom - this.top) / screen.tall }
  get open() { return this.scaleFor(screen.tall - 254 - this.low) }
  get peek() { return this.scaleFor(screen.tall - 326 - this.low) }
  get whole() { return this.scaleFor(this.top + 192) }

  /** The size after the keyboard has taken its share: all of it when the app is small, none when it is full. */
  private get shown() {
    const s = this.size.x, open = this.open
    if (this.lift <= 0) return s
    const talks = this.scene?.hasTalk() ?? false
    const dockTop = screen.tall - 74 - this.low - this.lift
    const cap = Math.max(0.14, this.scaleFor(dockTop - (talks ? 268 : 82)))
    const least = Math.min(s, cap, open)
    const squeezed = s <= open ? least : lerp(least, 1, (s - open) / (1 - open))
    return lerp(s, squeezed, clamp(this.lift / 120))
  }

  private bottomOf(s: number) {
    return this.top * clamp((1 - s) / (1 - this.open)) + screen.tall * s
  }

  /** The size whose bottom edge is at `bottom`. The other way round of `bottomOf`. */
  private sizeAt(bottom: number) {
    const slope = this.top / (1 - this.open)
    const s = (bottom - slope) / (screen.tall - slope)
    return s >= this.open ? s : this.scaleFor(bottom)
  }

  go(spring: Spring, to: number, v?: number) {
    spring.to = to
    if (v !== undefined) spring.v = v
    if (this.reduces) spring.set(to)
    this.wake()
  }

  /** Shrinks the app, waiting for the bar to slip off the edge first when it hasn't yet. */
  shrink(to: number, v?: number) {
    this.zoom = null
    // A bar on its way back down would never let the wait end.
    if (this.reduces || this.bar.x > 0.42 || this.bar.to <= 0.42) this.go(this.size, to, v)
    else { this.zoom = to; this.wake() }
  }

  grow(v?: number) {
    this.zoom = null
    this.go(this.size, 1, v)
  }

  /** Something else that moves on the same clock. Return false when it has come to rest. */
  join(step: (dt: number) => boolean) {
    this.also.add(step)
    this.wake()
  }

  leave(step: (dt: number) => boolean) { this.also.delete(step) }

  wake() { this.loop.wake() }
  stop() { this.loop.stop() }

  setKeyboard(inset: number) {
    const height = fromPoints(inset)
    this.rise = height > 0 ? height + Math.min(height, Math.max(0, screen.bottom - 6 - this.low)) : 0
    // A keyboard a screen of the person's own app brought up is none of our business.
    this.lift = this.isTyping ? this.rise : Math.min(this.lift, this.rise)
    this.wake()
  }

  setTyping(on: boolean) {
    this.isTyping = on
    // Letting go of the field keeps the lift, so everything comes down with the keyboard.
    if (on) this.lift = this.rise
  }

  private frame(dt: number) {
    advance(this.all, dt, () => {
      if (this.zoom === null || this.bar.x <= 0.42) return
      this.size.to = this.zoom
      this.zoom = null
    })
    let isMoving = this.zoom !== null
    for (const s of this.all) if (!s.rest()) isMoving = true
    for (const step of this.also) {
      if (step(dt)) isMoving = true
      else this.also.delete(step)
    }
    this.place()
    if (this.held && this.held.to !== 'up' && this.carry.x === 1) {
      this.held = null
      this.place()
    }
    return isMoving
  }

  /** Puts everything where the springs say. Safe to call at any time. */
  place() {
    const scene = this.scene
    const v = this.views
    if (!scene || !v.dock || !v.face || !v.facePress) return
    const tall = screen.tall, low = this.low
    const p = clamp(this.bar.x), s = this.shown, hero = clamp(this.hero.x)
    const lift = this.lift * clamp((p - 0.7) / 0.3)

    // The dock.
    const w = W(p), h = H(p), x = X(p), y = tall - UP(p) - low - lift
    const squeeze = 1 - 0.07 * this.press.x * (1 - p)
    const sit = hero > 0 ? clamp(1 - hero * 1.6) : 1
    const dockScale = squeeze * lerp(0.92, 1, sit)
    v.dock.pose(u(x + w * (1 - dockScale) / 2), u(y + h * (1 - dockScale) / 2), u(w), u(h), dockScale, u(R(p)), sit)
    v.warmClip?.pose(0, 0, u(w), u(h), 1, u(R(p)), clamp((p - 0.8) / 0.15))
    const glow = Math.max(0.001, clamp(this.glow.x, 0, 1.04))
    v.warm?.setScale(glow, 1, 1)
    v.warm?.setTranslation(-u(362) * (1 - glow) / 2, 0, 0)
    if (v.say) {
      v.say.opacity = clamp((p - 0.76) / 0.2)
      v.say.setHidden(p < 0.76)
      v.say.isUserInteractionEnabled = p > 0.9 && hero < 0.5
    }

    // Persona stands behind the bar's lower edge, ducks under it, and comes back up by the text field.
    const isLeft = p >= 0.7
    const faceW = Math.min(w, 104), faceH = isLeft ? 112 : 102
    const faceX = isLeft ? x : x + (w - faceW) / 2
    const isMelting = hero === 0 && w > faceW + 1
    // It takes the room the words above it leave, which on a short phone isn't much.
    const big = lerp(lerp(Math.min(500, tall - 344), lerp(this.standing(false).size, this.standing(true).size, clamp(this.room.x)), clamp(this.cast.x)), clamp(tall - this.lift - 355, 96, 176), clamp(this.lift / 200))
    const fw = lerp(faceW, 390, hero), fh = lerp(faceH, big, hero)
    const fx = lerp(faceX, 0, hero), fy = lerp(y + h, tall - this.lift, hero) - fh
    const scaled = (n: number, middle: number) => middle + (n - middle) * squeeze
    const cx = x + w / 2, cy = y + h / 2
    const left = scaled(fx, cx), over = scaled(fy, cy)
    v.facePress.setFrame({ x: u(left), y: u(over), width: u(fw * squeeze), height: u(fh * squeeze) })
    v.face.setFrame({ x: 0, y: 0, width: u(fw * squeeze), height: u(fh * squeeze) })
    v.face.pose(
      u(lerp(isLeft ? 100 : 90, big, hero) * squeeze), u((DUCK(p) * faceH * (1 - hero) + SINK * hero) * squeeze),
      u(R(p) * (1 - hero) * squeeze), isMelting,
    )
    v.face.lean(clamp(-this.bar.v * 0.35, -1, 1))

    // The apps, side by side.
    const current = scene.current()
    const cardTop = this.bottomOf(s) - tall * s
    const step = 390 * s + GAP
    const cards = scene.cards()
    cards.forEach((c, i) => {
      if (!c.card) return
      const far = Math.abs(i - this.which.x)
      const isAway = far > 1.7 || (s > 0.9995 && i !== current && far > 0.01)
      const left = (390 - 390 * s) / 2 + (i - this.which.x) * step
      const spot = { x: left + 195 * s, y: cardTop + tall * s / 2, s, r: s > 0.9995 ? 0 : 52 + (1 - s) * 30, opacity: isAway ? 0 : 1 }
      const at = i === current ? this.carried(spot) : spot
      c.card.pose(u(at.x - 195 * at.s), u(at.y - tall * at.s / 2), screen.width, screen.height, at.s, u(at.r), at.opacity)
      if (i === current) {
        const isUp = this.held !== null && at.s < 0.9995
        v.shadow?.pose(u(at.x - 195 * at.s), u(at.y - tall * at.s / 2), screen.width, screen.height, at.s, u(at.r), isUp ? at.opacity : 0)
      }
      const t = c.isBlank ? 0 : clamp(this.tabs.x)
      const fold = lerp(TABS, 0, t)
      const opacity = clamp((t - 0.12) * 4)
      c.tabs?.pose(u(14 + fold), u(tall - 82 - low), u(TABS - fold), u(66), 1, u(33), opacity)
      c.tabsClip?.pose(0, 0, u(TABS - fold), u(66), 1, u(33), 1)
      c.tabsInside?.setTranslation(-u(fold), 0, 0)
    })

    // The chat behind them.
    const talks = scene.hasTalk()
    const bottom = this.bottomOf(s)
    const isChat = this.isOut && talks
    const show = isChat ? p * clamp((this.open - 0.03 - s) / 0.05) : 0
    const from = bottom + 20, to = y - 56, room = Math.max(0, to - from)
    v.thread?.pose(0, u(from), screen.width, u(room), 1, 0, room > 24 ? show : 0)
    if (v.scroll && show > 0.001) {
      v.scroll.pose(0, u(room) - screen.height, screen.width, screen.height, 1, 0, 1)
      scene.pin(screen.height - u(room))
    }
    v.grab?.pose(0, u(bottom - 4), screen.width, u(30), 1, 0, isChat ? clamp((p - 0.7) / 0.2) : 0)
    // Without a chat the name stays, however small the keyboard has made the app.
    const seen = talks ? s : this.size.x
    const name = this.isOut ? p * clamp((seen - this.open + 0.03) / 0.03) * clamp((this.open + 0.155 - seen) / 0.08) : 0
    v.below?.pose(u(SIDE), u(bottom + (talks ? 20 : 9)), u(390 - 2 * SIDE), u(46), 1, 0, name)
    const isRoomy = 1 - clamp(this.lift / 60)
    v.ideas?.pose(0, u(y - 64), screen.width, u(46), 1, 0, scene.hasIdeas() ? clamp((p - 0.8) / 0.15) * name * isRoomy : 0)
    v.over?.pose(0, -u(this.lift), screen.width, screen.height, 1, 0, 1)
    v.hands?.pose(0, -u(this.lift), screen.width, screen.height, 1, 0, 1)
  }

  /** Where the app in front is, between its usual place and Persona's head. */
  private carried(home: Spot): Spot {
    const held = this.held
    if (!held) return home
    // A spring creeps up on its end. Going home it is there a little early, or a line of the page behind would show round the edge.
    const { from } = held, t = held.to === 'home' ? Math.min(1, this.carry.x * 1.015) : this.carry.x, p = this.perch
    const to = held.to === 'home' ? home
      : held.to === 'gone' ? { ...from, y: from.y + 60, s: from.s * 0.7, opacity: 0 }
      : { x: 195, y: p.top + p.height / 2 + this.dip.x, s: p.s, r: 62, opacity: 1 }
    return (this.last = {
      x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), s: Math.max(0.01, lerp(from.s, to.s, t)),
      r: Math.max(0, lerp(from.r, to.r, t)), opacity: clamp(lerp(from.opacity, to.opacity, t)),
    })
  }

  // Fingers. Each drag remembers where things were and moves them by as much as the finger has.

  /**
   * Pulls the app up into the chat, or back down, from the face or the dock. `size` is how small the
   * app is at the far end of the pull. `dy` is in real points, down is positive.
   */
  pull(from: number, size: number, dy: number) {
    const q = clamp(from - fromPoints(dy) / 300, -0.05, 1.05)
    this.zoom = null
    this.bar.set(clamp(q / 0.72))
    this.tabs.set(1 - clamp(q / 0.2))
    this.size.set(lerp(1, size, clamp((q - 0.3) / 0.7)))
    this.wake()
    return q
  }

  /** Moves the bottom edge of the app with the finger. */
  resize(from: number, dy: number) {
    // The app may have gone back to full size by itself while the finger was down.
    if (!this.isOut) return
    const least = this.scene?.hasTalk() ? this.whole : this.open
    let s = this.sizeAt(this.bottomOf(from) + fromPoints(dy))
    if (s < least) s = least - (least - s) * 0.25
    this.zoom = null
    this.size.set(Math.min(1, s))
    this.wake()
  }

  /** Where a throw would land, given its speed in real points a second. */
  landing(vy: number) {
    const v = fromPoints(vy) / screen.tall
    return { to: this.size.x + v * 0.14, v }
  }

  slide(from: number, dx: number) {
    if (!this.isOut) return
    const last = (this.scene?.cards().length ?? 1) - 1
    let f = from - fromPoints(dx) / (390 * this.size.x + GAP)
    if (f < 0) f *= 0.25
    if (f > last) f = last + (f - last) * 0.25
    this.which.set(f)
    this.wake()
  }

  /** Apps a second, from real points a second. */
  slideSpeed(vx: number) { return -fromPoints(vx) / (390 * this.size.x + GAP) }

  /** Turns the face towards a place on the screen, in the 390 point phone's points. */
  watch(x: number, y: number) {
    if (this.reduces || !this.views.facePress) return
    const f = this.views.facePress.getFrame()
    const dx = x - fromPoints(f.x + f.width / 2), dy = y - fromPoints(f.y + f.height * 0.4)
    const far = Math.hypot(dx, dy) || 1
    const reach = Math.min(0.8, far / 240)
    const isTyping = this.bar.to > 0.5
    this.views.face?.look(dx / far * reach * (isTyping ? 0.7 : 1), isTyping ? Math.min(dy / far * reach, 0.1) - 0.2 : dy / far * reach)
  }

  /** Eyes front, or up at the app it is holding. */
  rest() { this.views.face?.look(0, this.held?.to === 'up' ? -0.7 : this.bar.to > 0.5 ? -0.2 : 0) }
}
