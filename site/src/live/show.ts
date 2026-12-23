// What the page does as you go down it: each stop has a world, the page floods with its colour, and the phone turns once round and is that app.
import { laid } from '../phone/homography.ts'
import type { AppId, Phone } from '../phone/phone.ts'
import { reducesMotion } from '../phone/spring.ts'
import { Flat } from './flat.ts'
import type { Held, Stand } from './scene.ts'
import { BODY } from './size.ts'
import { Wave } from './wave.ts'
import { colour, WORLDS, type WorldId } from './worlds.ts'

interface Stop {
  el: HTMLElement
  /** Where the phone stands; without one it goes away. */
  slot: HTMLElement | null
  world: WorldId
}

const root = document.documentElement
/** How far down the window something belongs, whatever it is on its way from. */
function topOf(el: HTMLElement) {
  let y = -scrollY
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop
  return y
}
const number = (el: HTMLElement, name: string) => Number(el.dataset[name] ?? 0)

export class Show {
  private readonly stops: Stop[]
  private at: Stop
  private readonly phones = new Map<AppId, Phone>()
  /** The app that lies on the glass, and the world it was set out for. */
  private live: { phone: Phone, world: WorldId } | null = null
  /** The world its app was last set out for. Until someone goes on, or asks for another, it stays as they left it. */
  private posed: WorldId | null = null
  private readonly glass: HTMLElement
  private readonly paint: HTMLElement
  private readonly cover: HTMLElement
  private readonly listeners: ((stop: HTMLElement, world: WorldId) => void)[] = []
  private readonly isTouch = matchMedia('(pointer: coarse)')
  private isClose = false
  /** What the colour is running over now, for whoever wants to change as it comes by. */
  wave: Wave | null = null
  /** Someone has taken hold of the phone, or is using it. */
  onUsed: () => void = () => {}
  /** The button that gave the phone the keyboard. */
  private from: HTMLElement | null = null
  private isWanted = false
  private isAway = false
  private way = 1
  private was = scrollY
  private w = 0
  private h = 0

  constructor(private readonly stage: HTMLElement, private stand: Stand, private readonly makePhone: () => Promise<typeof Phone>) {
    this.stops = [...document.querySelectorAll<HTMLElement>('[data-world]')].map(el => ({ el, slot: el.querySelector<HTMLElement>('.slot'), world: el.dataset['world'] as WorldId }))
    this.at = this.stops[0]!
    this.paint = document.querySelector<HTMLElement>('.paint')!
    stage.prepend(stand.el)
    stage.insertAdjacentHTML('beforeend', `<div class="shade"></div><button type="button" class="close" aria-label="Put the phone back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/></svg></button><div class="glass" inert></div><button type="button" class="cover" hidden><span aria-hidden="true">Tap<br>to use</span></button>`)
    this.glass = stage.querySelector<HTMLElement>('.glass')!
    this.cover = stage.querySelector<HTMLElement>('.cover')!
    this.hear()
    this.listen()
    // What there is to play with holds still in the window, so the keyboard has to be told where it belongs.
    document.addEventListener('focusin', e => { const stop = (e.target as Element).closest('.toy')?.closest('.stop'); if (stop && stop !== this.at.el) stop.scrollIntoView() })
    // The page grows as it comes alive. Whoever is further down stays where they are.
    const place = this.place()
    root.classList.add('is-live')
    this.keep(place)
    this.measure()
    this.arrive(this.find(), true)
    stand.run(true)
  }

  get world() { return this.at.world }
  /** The stop someone is at. */
  get here() { return this.at.el }
  on(fn: (stop: HTMLElement, world: WorldId) => void) { this.listeners.push(fn); fn(this.at.el, this.at.world) }

  private hear() {
    this.stand.onFrame = () => this.lay()
    this.stand.onLost = () => {
      const { world } = this.stand, flat = new Flat()
      this.stand.run(false)
      this.stand.el.replaceWith(flat.el)
      this.stand = flat
      this.hear()
      this.measure()
      flat.wear(world)
      this.hold(true)
    }
  }

  /** Turns a stop, and the page if someone is at it, into another world. `isQuiet` is for when the phone itself shows the change. */
  become(el: HTMLElement, world: WorldId, isQuiet = false, from?: DOMRect) {
    const stop = this.stops.find(s => s.el === el)!
    if (stop.world === world) return
    stop.world = world
    colour(el, world)
    if (this.at !== stop) return
    this.flood(world, from)
    if (isQuiet) {
      this.stand.wear(world)
      this.stand.scatter(world)
      if (this.live) this.live.world = this.posed = world
      else this.posed = null
    } else {
      this.posed = null
      this.turn(world)
    }
    this.tell()
  }

  /** The app on the glass, if it can be used now. */
  phone(world = this.at.world) { return this.live?.world === world ? this.live.phone : null }

  /** Hands the phone to someone who came to it with the keyboard, or without seeing it. */
  use(from: HTMLElement) {
    this.from = from
    this.isWanted = true
    this.give()
  }
  private give() {
    if (!this.isWanted || !this.live) return
    this.isWanted = false
    if (this.isTouch.matches) this.close(true)
    else this.live.phone.focus()
  }

  // ---- where someone is ----

  private find() {
    let at = this.stops[0]!
    for (const s of this.stops) if (s.el.offsetParent !== null && s.el.getBoundingClientRect().top <= this.h * 0.5) at = s
    return at
  }

  /** What someone is looking at, and how far down the window it is. */
  private place() {
    // The first thing to read in the window, or the stop they are in.
    const el = [...document.querySelectorAll<HTMLElement>('dt, .stop:not(.near, .far, .mid) h2')].find(e => topOf(e) >= 0 && topOf(e) < innerHeight * 0.6)
      ?? this.stops.findLast(s => topOf(s.el) <= innerHeight * 0.5)?.el ?? this.at.el
    return { el, down: topOf(el) / innerHeight }
  }

  /** Safari doesn't do this by itself. Where a browser does, there is nothing left to move. */
  private keep({ el, down }: { el: HTMLElement, down: number }) {
    const off = topOf(el) - down * innerHeight
    if (scrollY > 0 && Math.abs(off) > 1) scrollBy({ top: off, behavior: 'instant' })
  }

  private arrive(stop: Stop, isFirst = false) {
    const isNew = stop !== this.at
    if (!isNew && !isFirst) return
    const before = this.at
    this.at = stop
    this.posed = null
    this.isWanted = false
    before.el.classList.remove('is-here')
    stop.el.classList.add('is-here')
    if (isFirst) this.dress(stop.world)
    else if (before.world !== stop.world) this.flood(stop.world)
    if (!isFirst) {
      // What is said here comes once its colour is under it.
      const box = stop.el.querySelector('.words, .notice h2, .questions h2')?.getBoundingClientRect(), down = Math.max(0, stop.el.getBoundingClientRect().top)
      stop.el.style.setProperty('--wait', `${box && this.wave ? Math.round(Math.min(380, this.wave.reaches(box.left + box.width / 2, box.top - down + box.height / 2))) : 0}ms`)
    }
    this.hold(isFirst)
    if (stop.slot) {
      if (isFirst) { this.stand.wear(stop.world); this.stand.scatter(stop.world) }
      else this.turn(stop.world)
    } else {
      this.hide()
      this.stand.scatter(null)
    }
    this.tell()
  }

  private tell() { for (const fn of this.listeners) fn(this.at.el, this.at.world) }

  private turn(world: WorldId) {
    this.hide()
    // Back from out of sight it is that app already.
    if (this.stand.world === world) this.stand.scatter(world)
    this.stand.turnInto(world, this.way)
    this.way = -this.way
  }

  /** Where the stop's slot is once the page has come to rest there. */
  private rest(): Held {
    const { slot, el } = this.at, { w, h } = this
    if (this.isClose) {
      // Safari's bars are over the foot of the window, and close up that is where the tabs are.
      const seen = visualViewport?.height ?? innerHeight
      return { x: 0, y: (h - seen) / 2, tall: Math.min(seen * 0.96, ((w - 20) * BODY.h) / BODY.w), rx: 0, ry: 0, rz: 0 }
    }
    if (!slot) return { x: w * 0.3, y: h * 1.15, tall: h * 0.8, rx: 0.5, ry: 0.9, rz: -0.5 }
    // Where a stop holds still, its phone is already where it will be then. Elsewhere it goes with the page.
    const box = slot.getBoundingClientRect(), pin = el.querySelector('.pin')!, off = getComputedStyle(pin).position === 'sticky' ? pin.getBoundingClientRect().top : 0
    return { x: box.left + box.width / 2 - w / 2, y: h / 2 - (box.top - off + box.height / 2), tall: box.height, rx: number(slot, 'rx'), ry: number(slot, 'ry'), rz: number(slot, 'rz') }
  }

  private hold(isAtOnce = false) {
    this.isAway = !this.at.slot
    this.stand.hold(this.rest(), isAtOnce)
  }

  private measure() {
    this.w = this.stage.clientWidth
    this.h = this.stage.clientHeight
    this.stand.resize(this.w, this.h)
  }

  // ---- the colour of the page ----

  private dress(world: WorldId, wave: Wave | null = null) {
    // What they are in now can't be asked of them: a stop has its next colours before the wave is there.
    const { bg, fg, pop, on } = WORLDS[world], was = root.style.getPropertyValue('--fg')
    // What stays while the colour goes by under it changes letter by letter, as it gets there.
    for (const el of document.querySelectorAll<HTMLElement>('header a, .hero.is-here .lead')) {
      if (!wave) this.inks.delete(el)
      else if (this.inks.has(el)) this.inks.get(el)!.waves.unshift({ wave, fg })
      else this.inks.set(el, { was, waves: [{ wave, fg }] })
    }
    if (wave) this.ink()
    for (const [k, v] of Object.entries({ bg, fg, pop, on })) root.style.setProperty(`--${k}`, v)
    if (!wave) this.paint.style.background = bg
    root.style.background = bg
    document.querySelector('meta[name=theme-color]')!.setAttribute('content', bg)
  }

  private readonly inks = new Map<HTMLElement, { was: string, waves: { wave: Wave, fg: string }[] }>()
  private isInking = false
  private ink() {
    if (this.isInking) return
    this.isInking = true
    const step = () => {
      for (const [el, ink] of this.inks) {
        // One that has gone all the way took everything before it along.
        const done = ink.waves.findIndex(w => w.wave.radius === Infinity)
        if (done >= 0) { ink.was = ink.waves[done]!.fg; ink.waves.length = done }
        if (!ink.waves.length) {
          el.classList.remove('is-inking')
          el.style.backgroundImage = ''
          this.inks.delete(el)
          continue
        }
        const { left, top } = el.getBoundingClientRect()
        el.classList.add('is-inking')
        el.style.backgroundImage = [...ink.waves.map(({ wave: { x, y, radius }, fg }) => `radial-gradient(circle at ${x - left}px ${y - top}px, ${fg} ${radius}px, #0000 ${radius + 1}px)`), `linear-gradient(${ink.was}, ${ink.was})`].join()
      }
      this.isInking = this.inks.size > 0
      if (this.isInking) requestAnimationFrame(step)
    }
    step()
  }

  /** The new colour runs out from the phone, or from what was pressed, until it is everywhere. */
  private flood(world: WorldId, from?: DOMRect) {
    this.wave = null
    if (reducesMotion()) return this.dress(world)
    const { x, y } = this.rest(), el = document.createElement('i')
    el.style.background = WORLDS[world].bg
    this.paint.append(el)
    const wave = new Wave(el, from ? from.left + from.width / 2 : this.w / 2 + x, from ? from.top + from.height / 2 : Math.max(0, this.h / 2 - y), this.w, this.h)
    this.wave = wave
    this.dress(world, wave)
    wave.finished.then(() => {
      // Another may have run over it by now.
      while (el.previousSibling) el.previousSibling.remove()
      this.paint.style.background = el.style.background
      el.remove()
      if (this.wave === wave) this.wave = null
    }, () => {})
  }

  // ---- the app on the glass ----

  private lay() {
    const { stand, glass } = this, { app } = WORLDS[this.at.world]
    glass.style.transform = this.cover.style.transform = laid(stand.quad(), 390, 844)
    const isHere = app !== null && !this.isAway && stand.world === this.at.world
    if (isHere && stand.isSettled && this.live?.world !== this.at.world) void this.show(app, this.at.world)
    // Once it is on it stays on while the phone is only carried, close or back.
    if (!(isHere && stand.isFacing) && glass.classList.contains('is-on')) this.hide()
  }

  private async make(app: AppId) {
    const Made = await this.makePhone(), had = this.phones.get(app)
    if (had) return had
    const phone = new Made(this.glass, app)
    phone.el.hidden = true
    this.phones.set(app, phone)
    return phone
  }

  private isShowing = false
  private async show(app: AppId, world: WorldId) {
    if (this.isShowing) return
    this.isShowing = true
    const isWanted = () => this.at.world === world && this.stand.isSettled && this.stand.world === world
    let phone: Phone | null = null
    try {
      phone = await this.make(app)
      const { pose } = WORLDS[world]
      if (pose && this.posed !== world) phone.pose(pose)
      this.posed = world
      phone.wake()
      for (let k = 0; k < 160 && !phone.isReady && isWanted(); k++) await new Promise(done => setTimeout(done, 25))
    } catch {
      // Its picture stays on the glass, and it is asked for again a little later.
      await new Promise(done => setTimeout(done, 1500))
    } finally {
      this.isShowing = false
    }
    if (!phone?.isReady || !isWanted()) {
      phone?.sleep()
      // Nobody else asks when nothing moves.
      if (this.live?.world !== this.at.world) setTimeout(() => this.lay(), 60)
      return
    }
    for (const other of this.phones.values()) if (other !== phone) { other.sleep(); other.el.hidden = true }
    phone.el.hidden = false
    this.live = { phone, world }
    this.stand.isHeld = this.isClose
    this.cover.setAttribute('aria-label', `Tap to use ${phone.el.getAttribute('aria-label')}`)
    this.glass.classList.add('is-on')
    this.useable()
    this.tell()
    this.give()
  }

  private hide() {
    this.glass.classList.remove('is-on')
    this.stand.isHeld = false
    this.live?.phone.sleep()
    this.live = null
    this.useable()
  }

  /** With a finger the phone has to be brought close first: at its size on the page its buttons are too small. */
  private useable() {
    const isOn = this.live !== null
    this.glass.inert = !isOn || (this.isTouch.matches && !this.isClose)
    this.cover.hidden = !isOn || !this.isTouch.matches || this.isClose
  }

  private close(isClose: boolean) {
    if (this.isClose === isClose) return
    this.isClose = isClose
    root.classList.toggle('is-close', isClose)
    // Once is enough to know it.
    root.classList.add('is-used')
    // Nothing else can be read or reached while it is.
    for (const el of document.querySelectorAll<HTMLElement>('header, .stop')) el.inert = isClose
    if (isClose) {
      this.stage.setAttribute('role', 'dialog')
      this.stage.ariaModal = 'true'
      this.stage.setAttribute('aria-label', this.live?.phone.el.getAttribute('aria-label') ?? 'The phone')
    } else for (const name of ['role', 'aria-modal', 'aria-label']) this.stage.removeAttribute(name)
    this.stand.isHeld = isClose
    this.stand.hold(this.rest())
    this.useable()
    if (isClose) this.live?.phone.focus()
    else {
      (this.from ?? this.cover).focus({ preventScroll: true })
      this.from = null
      this.arrive(this.find())
    }
  }

  /** Gets an app ready that will be asked for soon. */
  async ready(app: AppId) { (await this.make(app)).preload() }

  // ---- what it hears ----

  private listen() {
    const { stage, glass } = this
    let frame = 0
    let place = this.place(), noted = scrollY
    // While the window is changing, where they were before counts.
    const isSame = () => this.w === stage.clientWidth && this.h === stage.clientHeight
    const settle = () => {
      frame = 0
      // Turned on its side the window scrolls by itself, and is put back below.
      if (!isSame() || this.isClose) return
      place = this.place()
      noted = scrollY
      this.arrive(this.find())
      this.hold()
    }
    window.addEventListener('scroll', () => {
      this.stand.push(Math.max(-60, Math.min(60, scrollY - this.was)) * 0.006)
      this.was = scrollY
      frame ||= requestAnimationFrame(settle)
    }, { passive: true })
    new ResizeObserver(() => requestAnimationFrame(() => {
      if (isSame()) return
      // On a busy page someone may have gone on before that was noted: they stay where they went. At the very end it may be the window that moved them.
      if (Math.abs(scrollY - noted) < innerHeight || scrollY > root.scrollHeight - innerHeight - 4) this.keep(place)
      place = this.place()
      noted = scrollY
      this.measure()
      if (!this.isClose) this.arrive(this.find())
      this.hold(true)
    })).observe(stage)
    visualViewport?.addEventListener('resize', () => { if (this.isClose) this.hold() })
    document.addEventListener('visibilitychange', () => this.stand.run(!document.hidden))

    window.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return
      this.stand.point(e.clientX, e.clientY)
      this.live?.phone.lookAt(e.clientX, e.clientY)
    }, { passive: true })
    root.addEventListener('pointerleave', () => { this.stand.unpoint(); this.live?.phone.rest() })
    glass.addEventListener('pointerenter', () => { this.stand.isHeld = true; this.onUsed() })
    glass.addEventListener('pointerleave', () => { this.stand.isHeld = this.isClose })
    glass.addEventListener('focusin', () => this.onUsed())

    // Taken by its edge, or anywhere while its glass can't be used, it turns.
    window.addEventListener('pointerdown', e => this.grab(e), { capture: true })

    // Tapped, not turned.
    this.cover.addEventListener('click', () => { this.onUsed(); if (this.stand.isFacing) this.close(true) })
    stage.querySelector('.close')!.addEventListener('click', () => this.close(false))
    stage.querySelector('.shade')!.addEventListener('click', () => this.close(false))
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (this.isClose) this.close(false)
      else if (this.from && glass.contains(document.activeElement)) {
        this.from.focus({ preventScroll: true })
        this.from = null
      }
    })
  }

  private grab(e: PointerEvent) {
    const on = e.target as Element
    if (this.isClose || this.isAway || e.button || !this.stand.canTurn || on.closest('a, button:not(.cover), input, .glass, .shade')) return
    // Where there is something else to touch, only the phone itself will do.
    const [a, b, c, d] = this.stand.quad(), room = on.closest('.toy') ? Math.abs(d.y - a.y) * 0.022 : 34
    const left = Math.min(a.x, b.x, c.x, d.x) - room, right = Math.max(a.x, b.x, c.x, d.x) + room, top = Math.min(a.y, b.y) - room, foot = Math.max(c.y, d.y) + room
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > foot) return
    if (on.closest('.toy')) e.stopPropagation()
    this.onUsed()
    let x = e.clientX, y = e.clientY, v = 0, then = e.timeStamp, isGoing = false
    const from = { x, y }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      root.classList.remove('is-turning')
    }
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return
      if (!isGoing) {
        const dx = Math.abs(m.clientX - from.x), dy = Math.abs(m.clientY - from.y)
        // A finger going up or down is going somewhere else on the page.
        if (e.pointerType === 'touch' && dy > 8 && dy * 1.2 > dx) return stop()
        if (dx < 8) return
        isGoing = true
        this.hide()
        root.classList.add('is-turning')
      }
      const dt = Math.max(1, m.timeStamp - then) / 1000
      v = v * 0.5 + ((m.clientX - x) / dt) * 0.5
      this.stand.drag(m.clientX - x, m.clientY - y)
      x = m.clientX
      y = m.clientY
      then = m.timeStamp
    }
    const end = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return
      stop()
      if (isGoing) this.stand.letGo(u.type === 'pointercancel' || u.timeStamp - then > 90 ? 0 : v)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
}
