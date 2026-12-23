// What is said at each place: on the thing the film has for it, or beside the phone where there is nothing to write on.
import { laid, type Quad } from '../phone/homography.ts'
import { part, soft } from './ease.ts'
import { Typed } from './typed.ts'

/** Words beside the phone go over these frames of the next flight. */
const GOES = [0, 14] as const

export class Words {
  private readonly typed: Typed | null
  private readonly from: number
  private readonly to: number
  private readonly isSign: boolean
  /** The frame of the next flight where the film cuts to another world, and a sign with it. */
  private readonly until: number
  /** The frames of it over which the writing goes. On a sign, only where the phone is about to pass in front of it. */
  private readonly goes: readonly [number, number] | null
  private readonly size: [number, number]
  private isShown: boolean

  constructor(readonly el: HTMLElement, isTall: boolean) {
    // The film before may have left it up.
    this.isShown = el.classList.contains('is-here')
    const line = el.querySelector<HTMLElement>('.typed')
    this.typed = line && new Typed(line)
    const frames = (name: string) => el.dataset[name]?.split('-').map(Number) as [number, number] | undefined
    const [from, to] = frames('typed') ?? [0, 1]
    this.from = from
    this.to = to
    this.isSign = el.classList.contains('sign')
    this.until = Number(el.dataset['until'] ?? Infinity)
    this.goes = this.isSign ? frames(isTall ? 'goesTall' : 'goes') ?? null : GOES
    // A sign has the size its writing was laid out in; the film says where it hangs.
    const size = (isTall ? el.dataset['tall'] : el.dataset['wide'])?.split('x').map(Number)
    this.size = [size?.[0] ?? 0, size?.[1] ?? 0]
    if (this.isSign) Object.assign(el.style, { width: `${this.size[0]}px`, height: `${this.size[1]}px` })
  }

  hide() { this.set(false) }

  remeasure() { this.typed?.remeasure() }

  /** At the place itself. */
  stay(quad: Quad | null) { this.put(1, 0, quad) }
  /** On the way there. */
  arrive(frame: number, quad: Quad | null) { this.put(part(frame, this.from, this.to), 0, quad) }
  /** On the way out. */
  leave(frame: number, quad: Quad | null) {
    if (frame >= this.until) return this.hide()
    this.put(1, this.goes ? part(frame, ...this.goes) : 0, quad)
  }

  private put(said: number, gone: number, quad: Quad | null) {
    const isShown = said > 0 && gone < 1 && (!this.isSign || !!quad)
    this.set(isShown)
    if (!isShown) return
    this.typed?.show(said)
    this.el.classList.toggle('is-said', said === 1)
    this.el.style.opacity = `${1 - soft(gone)}`
    if (this.isSign) this.el.style.transform = laid(quad!, ...this.size)
    else this.el.style.translate = `0 ${-5 * soft(gone)}vh`
  }

  private set(isShown: boolean) {
    if (isShown === this.isShown) return
    this.isShown = isShown
    // Only out of sight: a screen reader and the keyboard can still get to it.
    this.el.classList.toggle('is-here', isShown)
    if (isShown) return
    this.el.classList.remove('is-said')
    this.el.style.opacity = ''
  }
}
