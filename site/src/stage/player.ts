// Shows a moment of the film: frames on the canvas where the browser can decode them, still pictures where it can't or where movement isn't wanted.
import type { Codec, Cut } from '../film/film.d.ts'
import { Reel, type Drawn } from '../film/reel.ts'
import { clamp, pause, soft } from './ease.ts'
import type { Fit } from './fit.ts'
import type { Beat, Now } from './timeline.ts'

export interface Screen {
  /** Puts a moment up, or what comes nearest, and says what is there. */
  show(now: Now, time: number): Drawn | null
  /** Asks for the parts around a beat. */
  near(beat: number): void
  /** Whether a flight can be played from a frame on, now or within a moment. */
  comes(flight: string, frame: number): Promise<boolean>
  /** The codec that was to play the film, once it has turned out not to work here. */
  readonly failed: Codec | null
  /** Where the picture goes in a window of `W` by `H`, above and below which `around` more can be seen. */
  lay(fit: Fit, W: number, H: number, around: number): void
  destroy(): void
}

/** How long one part melts into the next. They meet on the same picture; only the water or the paper in the air is further on. */
const MELT = 220
/** This many frames from where they meet the picture is another one, and two phones would show through each other: the melt is over by then. */
const APART = 4
/** A jump to somewhere else takes longer. */
const DISSOLVE = 420
/** The most a visitor waits for a flight to come in before the film cuts to where it leads. */
const PATIENCE = 1200
/** What didn't come is asked for again after this. */
const AGAIN = 3000

/** Where a picture is short of the window, what lies along its edge goes on out of focus: made tiny and then large again, which costs next to nothing where a CSS blur would halve the frame rate. */
const SOFT = [[160, 80], [18, 18], [5, 5], [180, 180]] as const
/** That edge is this much of the picture. Things from further in would turn up a second time, very large. */
const EDGE = 0.06

export class Moving implements Screen {
  private readonly reel: Reel
  private readonly picture = document.createElement('canvas')
  private readonly soft = SOFT.map(([width, height]) => {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { alpha: false })!
    Object.assign(canvas, { width, height })
    context.imageSmoothingQuality = 'high'
    return context
  })
  private readonly fill = this.soft.at(-1)!.canvas
  private isShort = false
  /** The part of the picture that is in the window: left, top, width and height, as shares of it. */
  private seen = [0, 0, 1, 1] as [number, number, number, number]
  /** Whether the larger gap is beside the picture, or above and below it. */
  private isNarrow = false
  private current = ''
  /** The place whose still picture is on the canvas. */
  private still = ''
  private frame = 0
  private since = 0
  private last: { segment: string, frame: number } | null = null
  private melt = MELT
  private wave = 0

  constructor(stage: HTMLElement, private readonly cut: Cut, codec: Codec, private readonly beats: () => readonly Beat[]) {
    this.picture.className = 'picture'
    this.fill.className = 'fill'
    stage.prepend(this.fill, this.picture)
    this.reel = new Reel(this.picture, cut, codec)
  }

  lay(fit: Fit, W: number, H: number, around: number) {
    const { x, y, w, h } = fit
    this.isShort = put(this.picture, fit, W, H, around)
    this.fill.hidden = !this.isShort
    this.isNarrow = (W - w) / 2 > Math.max(y, H - y - h) + around
    const left = clamp(-x / w), top = clamp((-around - y) / h)
    this.seen = [left, top, Math.min(1 - left, W / w), Math.min(1 - top, (H + 2 * around) / h)]
  }

  get failed() { return this.reel.failed }

  near(beat: number) {
    const beats = this.beats(), names = beats.flatMap(b => [b.flight?.name ?? [], b.loop.name].flat())
    const here = names.indexOf(beats[beat]!.loop.name)
    // The still pictures are small: they are here when the film isn't.
    for (const { el } of beats.slice(Math.max(0, beat - 1), beat + 2)) stillOf(el).loading = 'eager'
    // What comes next first, then what was before. From the top only the way to the first stop, since not everyone goes further.
    const wave = ++this.wave, list = (beat ? [0, -1, 1, 2, 3, 4, -2, -3] : [0, 1, 2]).flatMap(i => names[here + i] ?? [])
    let isLost = false
    // Two at a time, so that the one needed soonest has the line nearly to itself.
    const fetch = async () => {
      for (let name = list.shift(); name && wave === this.wave; name = list.shift()) await this.reel.load(name).catch(() => { isLost = true })
    }
    void Promise.all([fetch(), fetch()]).then(async () => {
      if (!isLost) return
      await pause(AGAIN)
      if (wave === this.wave) this.near(beat)
    })
  }

  async comes(flight: string, frame: number) {
    const until = performance.now() + PATIENCE
    while (!this.reel.holds(flight, frame)) {
      if (performance.now() > until) return false
      await pause(40)
    }
    return true
  }

  show({ beat, segment, frame }: Now, time: number) {
    // Until a move is here what was before it goes on. It can start while the rest of it is still coming; a stop goes round, so it needs all of its frames.
    const isWaiting = !segment.loop && !!this.current && this.isNext(this.current, segment.name)
    const isNew = segment.name !== this.current && this.reel.holds(segment.name, segment.loop ? undefined : Math.round(frame))
    if (isNew) {
      if (this.current) {
        this.last = { segment: this.current, frame: this.frame }
        this.melt = this.isNext(this.current, segment.name) ? MELT : DISSOLVE
      }
      this.current = segment.name
      this.since = time
    }
    // A stop whose film isn't here yet has its still picture, on which the way there ends. So has a move out of nowhere.
    else if (segment.name !== this.current && !isWaiting) {
      const isLeaving = !segment.loop && frame < segment.frames / 2 && beat > 0
      const drawn = this.stand(this.beats()[isLeaving ? beat - 1 : beat]!)
      if (drawn || !this.current) return drawn
    }
    const now = segment.name === this.current ? segment : this.cut.segments.find(s => s.name === this.current)!
    if (now.loop) this.frame = Math.floor(((time - this.since) / 1000) * now.fps) % now.frames
    else if (now === segment) this.frame = frame
    const left = 1 - clamp(Math.max((time - this.since) / this.melt, this.melt === MELT ? this.apart() / APART : 0))
    if (!left) this.last = null
    const drawn = this.reel.draw({ segment: this.current, frame: this.frame }, this.last ? { ...this.last, mix: soft(left) } : undefined)
    // Its first frame isn't decoded yet.
    if (!drawn && this.still) return { segment: this.still, frame: 0 }
    this.still = ''
    this.blur()
    return drawn
  }

  /** How many frames the flight in the melt is from the picture it shares with the place. */
  private apart() {
    if (!this.last) return 0
    const { segments } = this.cut, index = (name: string) => segments.findIndex(s => s.name === name)
    const was = index(this.last.segment), is = index(this.current), isFlight = !segments[is]!.loop
    const flight = isFlight ? is : was, place = isFlight ? was : is, frame = isFlight ? this.frame : this.last.frame
    return flight > place ? frame : segments[flight]!.frames - 1 - frame
  }

  private blur() {
    if (!this.isShort) return
    const { width: w, height: h } = this.picture, [first, less, least, last] = this.soft, { width: W, height: H } = first!.canvas, [x, y, wide, high] = this.seen
    for (const end of [0, 1]) {
      if (this.isNarrow) first!.drawImage(this.picture, end * (1 - EDGE) * w, y * h, EDGE * w, high * h, (end * W) / 2, 0, W / 2, H)
      else first!.drawImage(this.picture, x * w, end * (1 - EDGE) * h, wide * w, EDGE * h, 0, (end * H) / 2, W, H / 2)
    }
    // Above and below it is stretched so far that anything still to be made out would hang there like a curtain.
    const steps = this.isNarrow ? [first!, less!, last!] : [first!, less!, least!, last!]
    steps.reduce((from, to) => {
      to.drawImage(from.canvas, 0, 0, to.canvas.width, to.canvas.height)
      return to
    })
  }

  /** Puts up the still picture of a place, which is its first frame. Until it has come in, what is there stays; where nothing is, the words don't wait for it. */
  private stand({ el, loop }: Beat): Drawn | null {
    const still = stillOf(el)
    if (!still.complete || !still.naturalWidth) return this.current || this.still ? null : { segment: loop.name, frame: 0 }
    // Every time: until it is decoded, drawing it does nothing.
    this.picture.getContext('2d')!.drawImage(still, 0, 0, this.picture.width, this.picture.height)
    if (this.still !== loop.name) {
      this.reel.forget()
      this.still = loop.name
    }
    this.blur()
    this.current = ''
    this.last = null
    return { segment: loop.name, frame: 0 }
  }

  private isNext(a: string, b: string) {
    const names = this.cut.segments.map(s => s.name)
    return Math.abs(names.indexOf(a) - names.indexOf(b)) === 1
  }

  destroy() {
    this.wave++
    this.reel.destroy()
    this.picture.remove()
    this.fill.remove()
  }
}

/** The still picture of a place. */
export const stillOf = (place: HTMLElement) => place.querySelector<HTMLImageElement>('.poster img')!

/** Sizes the picture and says whether it leaves any of what can be seen empty. Its edges are softened where it does. */
function put(el: HTMLElement, { x, y, w, h }: Fit, W: number, H: number, around: number) {
  const at = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`
  if (el.style.transform !== at) el.style.transform = at
  el.style.width = `${w}px`
  el.style.height = `${h}px`
  // The wider the gap, the longer the melt into it. Under a phone's own bars it is short.
  const deep = around ? 0.05 * h : 0.11 * h
  const melts = [[(W - w) / 2, 0.11 * w], [y + around, deep], [H + around - y - h, deep]].map(([gap, most]) => (gap! > 0.5 ? Math.min(most!, gap! * 2.4) : 0))
  const isShort = melts.some(m => m > 0)
  el.toggleAttribute('data-short', isShort)
  if (isShort) ['--beside', '--above', '--below'].forEach((name, i) => el.style.setProperty(name, `${melts[i]!.toFixed(1)}px`))
  return isShort
}

/** The first picture of each place, one melting into the next by CSS. */
export class Still implements Screen {
  readonly failed = null
  private shown: Beat | null = null

  constructor(private readonly beats: () => readonly Beat[]) {}

  lay(fit: Fit, W: number, H: number, around: number) { put(stillOf(this.shown!.el), fit, W, H, around) }

  near(beat: number) { for (const { el } of this.beats().slice(beat, beat + 2)) stillOf(el).loading = 'eager' }

  /** Nothing moves, so nothing is ridden. */
  async comes() { return false }

  show({ beat, segment, frame }: Now) {
    const isLeaving = !segment.loop && frame < segment.frames / 2 && beat > 0
    const at = this.beats()[isLeaving ? beat - 1 : beat]!
    if (at !== this.shown) {
      this.shown?.el.classList.remove('is-shown')
      at.el.classList.add('is-shown')
      this.shown = at
    }
    return { segment: at.loop.name, frame: 0 }
  }

  destroy() { this.shown?.el.classList.remove('is-shown') }
}
