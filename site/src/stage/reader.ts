// Where the visitor is, said so that it still holds when the page has other lengths: once the film has come in, in a window of another size, or after a reload.
import { where, type Beat } from './timeline.ts'

/** A place in the film and how far past its stop, in window heights (less than nothing on the way there). Or a piece of the text that scrolls over the film, and how far down the window that is. */
export type Moment = { beat: number; past: number } | { piece: number; down: number }

/** This far down the window is where one reads. */
const EYE = 0.3

export class Reader {
  private readonly pieces: HTMLElement[]

  constructor(private readonly sections: readonly HTMLElement[], private readonly over: HTMLElement) {
    this.pieces = [...over.querySelectorAll<HTMLElement>('h2, .lead, .giant, li, dt')]
  }

  /** `H` is the window height the beats were measured with. There are none before the film: then the places lie one under the other. */
  now(beats: readonly Beat[], H: number): Moment {
    const { top, bottom } = this.over.getBoundingClientRect()
    if (top < innerHeight / 2 && bottom > innerHeight / 2) {
      const downs = this.pieces.map(p => p.getBoundingClientRect().top / innerHeight)
      const piece = downs.reduce((best, down, i) => (Math.abs(down - EYE) < Math.abs(downs[best]! - EYE) ? i : best), 0)
      return { piece, down: downs[piece]! }
    }
    if (beats.length) {
      const { beat } = where(beats, scrollY)
      return { beat, past: (scrollY - beats[beat]!.at) / H }
    }
    const beat = this.place()
    return { beat, past: beat ? 0 : scrollY / H }
  }

  /** The place in the middle of the window while there is no film. */
  place() { return Math.max(0, this.sections.findLastIndex(s => s.getBoundingClientRect().top <= innerHeight / 2)) }

  /** The scroll position that has a moment on the screen. */
  top(moment: Moment, beats: readonly Beat[], H: number): number {
    if ('piece' in moment) {
      const piece = this.pieces[moment.piece]
      return piece ? scrollY + piece.getBoundingClientRect().top - moment.down * innerHeight : scrollY
    }
    const beat = beats[moment.beat]
    if (!beat) return this.sections[moment.beat]?.offsetTop ?? scrollY
    // Whoever stood at the stop still does, whatever the rounding.
    if (moment.past >= 0) return Math.max(beat.flight ? beat.at + 1 : 0, beat.at + moment.past * H)
    return Math.max(beat.own, beat.at + moment.past * H)
  }
}
