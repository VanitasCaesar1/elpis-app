// The film behind the page and everything that lives in it. Scrolling is what plays it; each frame, whatever the picture shows, the apps, the words and Persona are put where it has them.
import APPS from '../phone/apps.json'
import type { Codec, Cut, CutName, Marks } from '../film/film.d.ts'
import { Reel, type Drawn } from '../film/reel.ts'
import type { AppId, Pose } from '../phone/phone.ts'
import { CloseUp } from './closeup.ts'
import { lerp, pause, soft, travel } from './ease.ts'
import { fit, quad, TALL } from './fit.ts'
import { Held } from './held.ts'
import { Moving, Still, stillOf, type Screen } from './player.ts'
import { Reader, type Moment } from './reader.ts'
import { Ride } from './ride.ts'
import { Sun } from './sun.ts'
import { measure, placeOf, where, type Beat } from './timeline.ts'
import { Words } from './words.ts'

/** The app at each stop, and how the film leaves it there. */
const STOPS: Record<string, { app: AppId; pose?: Pose }> = {
  guitar: { app: 'guitar', pose: { tab: 'chords', data: { chord: 'Em' } } },
  stadium: { app: 'run' },
  floor: { app: 'spanish' },
  garden: { app: 'plants', pose: { tab: 'pots' } },
  row: { app: 'guitar', pose: { tab: 'chords', data: { chord: 'G' } } },
  sky: { app: 'guitar', pose: { tab: 'twinkle', undo: 'chords' } },
}
/** The picture follows the page this closely, in ms. */
const LAG = 85
/** The frame of the flight to the stars where the new tab is in the bar. */
const ADDED = 48
/** What scrolls over the film is round at both ends: this much of the window's width before it covers the corners. */
const ROUND = 0.2
/** The film's own speed, for when the page scrolls by itself. */
const FPS = 34
/** On a line that is down, the list of the film's parts is asked for again after this. */
const AGAIN = 2500
/** The most a visitor waits for something that isn't here yet before the page makes do without it. */
const PATIENCE = 3000

export class Stage {
  readonly sun: Sun
  readonly ride = new Ride()
  private readonly held = new Map<AppId, Held>()
  private readonly closeUp: CloseUp
  private readonly sections: HTMLElement[]
  private readonly over: HTMLElement
  private readonly reader: Reader
  private readonly isStill = matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true
  private words: Words[] = []
  private beats: Beat[] = []
  /** There is none until the film's list has come in. Until then the page is pictures and words, one place under the other. */
  private screen: Screen | null = null
  private cut!: Cut
  /** The film last asked for, and how many times one was. */
  private asked: CutName | null = null
  private turn = 0
  /** Codecs that were said to work here and don't. */
  private readonly failed: Codec[] = []
  private y = 0
  private then = 0
  private beat = -1
  private H = 0
  /** How much more of the picture can be seen above and below the window: a phone's browser shows it under its own bars. */
  private around = 0
  private isCovered = false
  private adding = 0
  /** Where the visitor was, and the window's size then: one that changes size may move the page before it says so. */
  private last: { moment: Moment; y: number; w: number; h: number } | null = null
  private settle!: () => void
  private readonly settled = new Promise<void>(done => { this.settle = done })

  /** `cuts` are the addresses of the wide and the tall film, which comes in by itself. */
  constructor(private readonly el: HTMLElement, private readonly cuts: Record<CutName, string>) {
    this.sections = [...document.querySelectorAll<HTMLElement>('.beat')]
    this.over = document.querySelector<HTMLElement>('.over')!
    this.reader = new Reader(this.sections, this.over)
    this.sun = new Sun(el, this.isStill)
    this.closeUp = new CloseUp(el)
    window.addEventListener('pointermove', e => this.look(e), { passive: true })
    window.addEventListener('pointerdown', e => this.look(e), { passive: true })
    // What is said at a place can be reached with the keyboard from anywhere: the film goes there. So can the phone, from the questions over it.
    this.sections.forEach((s, i) => s.addEventListener('focusin', e => this.reveal(i, e.target as Element)))
    el.addEventListener('focusin', e => { if (!this.closeUp.isOn) this.reveal(this.beat, e.target as Element) })
    let timer = 0
    window.addEventListener('resize', () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => this.resize(), 120)
    })
    // Its text may become longer or shorter by itself, when the font comes in.
    new ResizeObserver(() => { if (this.screen) this.measure() }).observe(this.over)
    this.goOn()
    void this.load()
  }

  /** A visit goes on where it was after a reload, or on the way back from another page. The browser would only know a number of pixels, from a page that had other lengths. */
  private goOn() {
    history.scrollRestoration = 'manual'
    const save = () => history.replaceState({ moment: this.last?.moment ?? this.reader.now([], innerHeight) }, '')
    addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', () => { if (document.hidden) save() })
    document.addEventListener('click', e => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null
      // To a link with the address it already has, WebKit goes “back”: what is saved would hold the visitor where they are.
      if (a) a.href === location.href ? history.replaceState(null, '') : save()
    }, true)
    addEventListener('popstate', () => {
      this.ride.take()
      this.closeUp.drop()
      this.enter()
    })
    if (!this.aim()) return
    this.enter()
    // With a place in the address, the browser goes there once more when the last of the page is in.
    addEventListener('load', () => requestAnimationFrame(() => { if (isAt(named())) this.enter() }), { once: true })
  }

  /** Where this visit was left, or else the place where what the address names is said. */
  private aim(): Moment | null {
    const target = named(), beat = target?.closest('.words') ? this.sections.findIndex(s => s.contains(target)) : -1
    return kept() ?? (beat < 0 ? null : { beat, past: 0 })
  }

  /** Goes to a stop if what has the keyboard there can't be seen from here. */
  private reveal(i: number, focused: Element) {
    const beat = this.beats[i]
    if (!beat || this.ride.isOn) return
    const { x, y, width, height } = focused.getBoundingClientRect(), isUnder = this.over.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    if (isUnder || where(this.beats, scrollY).segment !== beat.loop) scrollTo({ top: beat.at + 2, behavior: 'instant' })
  }

  private enter() {
    const moment = this.aim()
    if (moment) return this.jump(this.reader.top(moment, this.beats, this.H))
    named()?.scrollIntoView({ behavior: 'instant' })
    this.y = scrollY
  }

  private jump(y: number) {
    scrollTo({ top: y, behavior: 'instant' })
    this.y = scrollY
  }

  private get name(): CutName { return innerWidth / innerHeight < TALL ? 'port' : 'land' }

  /** Brings in the film for the window's shape. What is up stays up until the new one has a picture to show. */
  private async load() {
    const { name } = this, turn = ++this.turn, isOver = () => turn !== this.turn
    this.asked = name
    const cut = await list(this.cuts[name], isOver)
    if (!cut) return
    const codec = this.isStill ? null : await Reel.choose({ cuts: { [name]: cut } }, this.failed)
    await come(stillOf(this.sections[Math.max(0, this.screen ? this.beat : this.reader.place())]!))
    if (isOver()) return

    const isFirst = !this.screen
    // The first film finds the visitor where the visit began, or wherever they have got to in the meantime.
    const moment = !isFirst ? this.last!.moment : Math.abs(scrollY - this.y) > 4 && !isAt(named()) ? this.reader.now([], innerHeight) : this.aim()
    this.screen?.destroy()
    this.cut = cut
    this.screen = codec ? new Moving(this.el, cut, codec, () => this.beats) : new Still(() => this.beats)
    document.documentElement.classList.toggle('is-moving', !!codec)
    document.documentElement.classList.toggle('is-still', !codec)
    document.documentElement.classList.toggle('is-tall', name === 'port')
    this.words = this.sections.map(s => new Words(s.querySelector<HTMLElement>('.words')!, name === 'port'))
    for (const w of this.words) w.hide()
    void document.fonts.ready.then(() => { for (const w of this.words) w.remeasure() })
    this.measure(moment)
    if (!moment) this.enter()
    this.beat = -1
    if (isFirst) requestAnimationFrame(this.tick)
    this.settle()
  }

  private resize() {
    for (const w of this.words) w.remeasure()
    if (this.closeUp.isOn) this.closeUp.fit()
    // A phone's browser bars come and go while scrolling: the page keeps its lengths, only the picture is fitted again.
    const isBars = innerWidth === this.last?.w && Math.abs(this.el.clientHeight - this.H) <= 160 && matchMedia('(pointer: coarse)').matches
    if (this.screen) isBars ? this.remember() : this.measure()
    if (this.name !== this.asked) void this.load()
  }

  private remember() { this.last = { moment: this.reader.now(this.beats, this.H), y: scrollY, w: innerWidth, h: innerHeight } }

  /** Lengths are measured again; the visitor stays where they were. */
  private measure(moment = this.last?.moment ?? null) {
    this.H = this.el.clientHeight
    this.reach()
    const find = (name: string) => this.cut.segments.find(s => s.name === name)!
    this.beats = measure(this.sections, find, this.H, this.isStill)
    if (moment) this.jump(this.reader.top(moment, this.beats, this.H))
    this.remember()
  }

  /** Safari on iPhone shows the page under its own bars, above and below the window. How far isn't said: this is the most it can be. */
  private reach() {
    const isPhone = CSS.supports('-webkit-touch-callout', 'none') && innerWidth / innerHeight < TALL
    this.around = isPhone ? Math.max(0, Math.round((screen.height * innerWidth) / screen.width - this.H)) : 0
    this.el.style.setProperty('--around', `${this.around}px`)
  }

  /** Starts bringing in the film of a place someone is about to go to. */
  prepare(loop: string) { this.screen?.near(this.indexOf(loop)) }

  private indexOf(loop: string) { return this.sections.findIndex(s => s.dataset['loop'] === loop) }

  /** Goes to a place through the last of the flight that leads to it, `from` a frame of that flight. Says whether it got there. */
  async go(loop: string, from = 0): Promise<boolean> {
    const i = this.indexOf(loop), { hands } = this.ride
    if (!this.screen) await Promise.race([this.settled, pause(PATIENCE)])
    // Whoever has taken the page in the meantime wants something else.
    if (this.ride.hands !== hands) return false
    if (!this.screen) {
      // Without the film the same place is further down the page.
      this.sections[i]!.scrollIntoView({ behavior: 'instant' })
      return true
    }
    const { flight } = this.beats[i]!
    this.screen.near(i)
    const canRide = flight && await this.screen.comes(flight.name, from)
    if (this.ride.hands !== hands) return false
    const beat = this.beats[i]!, stop = beat.at + 2
    if (!canRide) {
      this.jump(stop)
      return true
    }
    const start = placeOf(beat, from), isNear = scrollY <= beat.at && scrollY >= this.beats[i - 1]!.at - 2 && from === 0
    // Not through what is left of the stop it begins at, where nothing moves.
    scrollTo({ top: isNear ? Math.max(scrollY, start) : start, behavior: 'instant' })
    const frames = isNear ? flight.frames : flight.frames - from, way = (scrollY - stop) / this.H
    return this.ride.to(left => this.beats[i]!.at + 2 + way * left * this.H, (frames / FPS) * 1000, isNear || from === 0 ? t => lerp(t, travel(t), 0.55) : t => 1 - (1 - t) ** 1.6)
  }

  /** Asks the phone at this stop for a change, for whoever reads about it beside it. “Undo it” there is about the song, whatever has been changed since. */
  tell(change: string) {
    const stop = STOPS[this.beats[this.beat]?.loop.name ?? '']
    if (!stop) return
    const { phone } = this.hold(stop.app)
    change === 'undo' ? phone.without('twinkle') : phone.ask(change)
  }

  /** For whoever came with the keyboard: on to the phone at a place, as soon as it is live. */
  async toPhone(loop: string) {
    const had = document.activeElement, until = performance.now() + PATIENCE
    while (performance.now() < until && document.activeElement === had) {
      const held = [...this.held.values()].find(h => h.isShown && h.isFor(loop))
      if (held) return held.phone.focus()
      await pause(60)
    }
  }

  private readonly tick = (time: number) => {
    requestAnimationFrame(this.tick)
    const dt = Math.min(50, time - this.then), y = scrollY, screen = this.screen!
    this.then = time
    if (this.last!.y !== y && this.last!.w === innerWidth && this.last!.h === innerHeight) this.remember()
    const gap = y - this.y
    // A jump is a cut, not a ride through everything on the way.
    if (this.ride.isOn || this.isStill || Math.abs(gap) < 0.5 || Math.abs(gap) > this.H * 2.2) this.y = y
    else this.y += gap * (1 - Math.exp(-dt / LAG))
    this.tone(y)

    const top = this.over.offsetTop, round = this.el.clientWidth * ROUND, isCovered = y > top + round && y + this.H < top + this.over.offsetHeight - round
    if (isCovered !== this.isCovered) {
      this.isCovered = isCovered
      this.el.style.visibility = isCovered ? 'hidden' : ''
    }
    const now = where(this.beats, this.y)
    if (now.beat !== this.beat) {
      this.beat = now.beat
      screen.near(now.beat)
    }
    if (isCovered) {
      this.clear(time)
      return
    }
    const drawn = screen.show(now, time), { failed } = screen
    if (failed && !this.failed.includes(failed)) {
      this.failed.push(failed)
      void this.load()
    }
    if (drawn) this.lay(drawn, time)
  }

  private clear(time: number) {
    for (const w of this.words) w.hide()
    for (const h of this.held.values()) h.show(false, null, time)
  }

  /** Puts everything where this frame has it. */
  private lay({ segment: name, frame }: Drawn, time: number) {
    const i = this.beats.findIndex(b => b.loop.name === name || b.flight?.name === name), beat = this.beats[i]!
    const segment = beat.loop.name === name ? beat.loop : beat.flight!, isPlace = segment.loop
    const k = isPlace ? 1 : frame / (segment.frames - 1), before = this.beats[i - 1]
    const pan = (b: Beat | undefined) => Number(b?.el.dataset['pan'] ?? 0.5)
    const W = this.el.clientWidth, H = this.el.clientHeight, at = fit(this.cut, W, H, lerp(pan(before), pan(beat), soft(k)))
    this.screen!.lay(at, W, H, this.around)

    const mark = (marks: Marks) => (marks ? marks[marks.length === 1 ? 0 : frame] ?? null : null)
    const box = (marks: Marks) => { const m = mark(marks); return m && quad(m, at) }
    this.sun.place(mark(segment.sun), at, time)

    const sign = box(segment.sign)
    this.words.forEach((w, j) => {
      if (j === i) isPlace ? w.stay(sign) : w.arrive(frame, sign)
      else if (j === i - 1 && !isPlace) w.leave(frame, sign)
      else w.hide()
    })

    const near = isPlace || k > 0.45 ? beat : before, glass = box(segment.corners)
    const stop = near && STOPS[near.loop.name]
    if (stop) this.hold(stop.app).prepare(near.loop.name, stop.pose, time)
    for (const h of this.held.values()) {
      if (h === this.closeUp.held) {
        // It goes back to where it is by then, in a window that may have been turned.
        if (glass) h.quad = glass
        continue
      }
      h.show(isPlace && stop?.app === h.app && h.isFor(beat.loop.name), glass, time)
    }
    // The app after this one starts loading while there is time.
    const next = isPlace && STOPS[this.beats[i + 1]?.loop.name ?? '']
    if (next && next.app !== stop?.app) this.hold(next.app).prepare(this.beats[i + 1]!.loop.name, next.pose, time)
  }

  private hold(app: AppId) {
    let held = this.held.get(app)
    if (!held) {
      held = new Held(this.el, app, APPS[app].name)
      this.held.set(app, held)
      const h = held
      held.cover.addEventListener('click', () => this.closeUp.open(h))
      held.phone.on('change', id => this.changed(app, id))
    }
    return held
  }

  private changed(app: AppId, id: string) {
    clearTimeout(this.adding)
    if (app !== 'guitar') return
    // What is said about the song goes by whether it is there.
    this.sections[this.indexOf('sky')]!.toggleAttribute('data-undone', !this.held.get(app)!.phone.has('twinkle'))
    // Asked for on the live phone, it is there already: the film goes on from after it is added, unless it is undone or left by then.
    const isThere = () => where(this.beats, scrollY).segment.name === 'row' && !this.closeUp.isOn
    if (id !== 'twinkle' || !isThere()) return
    this.adding = window.setTimeout(() => { if (isThere()) void this.go('sky', ADDED) }, 1100)
  }

  private tone(y: number) {
    const { over } = this, top = over.offsetTop - 40, isOver = y >= top && y < top + over.offsetHeight
    const { beat, segment, frame } = where(this.beats, this.y)
    const of = !segment.loop && frame < segment.frames / 2 ? Math.max(0, beat - 1) : beat
    const tone = isOver ? 'light' : this.beats[of]!.el.dataset['tone'] ?? 'dark'
    const root = document.documentElement
    if (root.dataset['tone'] !== tone) root.dataset['tone'] = tone
  }

  private looking = 0
  private look(e: PointerEvent) {
    clearTimeout(this.looking)
    this.sun.her.lookAt(e.clientX, e.clientY)
    for (const h of this.held.values()) if (h.isShown) h.phone.lookAt(e.clientX, e.clientY)
    this.looking = window.setTimeout(() => {
      this.sun.her.rest()
      for (const h of this.held.values()) if (h.isShown) h.phone.rest()
    }, 2600)
  }
}

/** Where this visit was left, if it goes on from before. */
const kept = () => (history.state as { moment?: Moment } | null)?.moment ?? null
/** What the address names. */
const named = () => document.getElementById(location.hash.slice(1))
/** Whether the page stands where the browser itself would go for something. */
const isAt = (el: HTMLElement | null) => !!el && Math.abs(el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)) < 3

/** Waits for a picture, but not for ever. */
async function come(picture: HTMLImageElement) {
  picture.loading = 'eager'
  await Promise.race([picture.decode().catch(() => {}), pause(PATIENCE)])
}

/** The list of a film's parts, asked for until it comes or isn't wanted any more. */
async function list(path: string, isOver: () => boolean): Promise<Cut | null> {
  while (!isOver()) {
    try {
      const response = await fetch(path)
      if (response.ok) return await response.json() as Cut
    } catch { /* The line is down. */ }
    await pause(AGAIN)
  }
  return null
}
