// Which part of the film each stretch of the page plays: a flight, then the place it arrives at, for as long as there is page to scroll there.
import type { Segment } from '../film/film.d.ts'
import { clamp } from './ease.ts'

export interface Beat {
  el: HTMLElement
  /** The flight that leads here. The first place has none. */
  flight: Segment | null
  loop: Segment
  /** Scroll positions: where the stage is this beat's, where the flight begins and where it has arrived. */
  own: number
  from: number
  at: number
}

export interface Now {
  beat: number
  segment: Segment
  /** Which frame of a flight; 0 at a place, whose frames go by on their own clock. */
  frame: number
}

/** Page to scroll for each frame of a flight, as a share of the window's height. */
const PACE = 0.0078

/** Gives every beat its length on the page and says where its parts begin. `H` is the window's height. */
export function measure(sections: readonly HTMLElement[], find: (name: string) => Segment, H: number, isStill: boolean): Beat[] {
  const beats = sections.map(el => {
    const flight = el.dataset['flight'] ? find(el.dataset['flight']) : null
    const long = flight ? (isStill ? 0.7 : flight.frames * PACE) * H : 0
    el.style.height = `${Math.round(long + Number(el.dataset['stay']) * H)}px`
    return { el, flight, loop: find(el.dataset['loop']!), long }
  })
  return beats.map(({ long, ...beat }, i) => {
    // Under something that is scrolling away, the flight may begin before the page's edge gets there. It has its first picture up from the middle of what covers it.
    const top = beat.el.offsetTop, from = top - Number(beat.el.dataset['lead'] ?? 0) * H, before = beats[i - 1]?.el
    // An address with a place in it leads to the stop, not to where the way there begins.
    if (beat.flight) beat.el.style.scrollMarginTop = `${Math.round(top - from - long) - 2}px`
    return { ...beat, own: from < top ? (before!.offsetTop + before!.offsetHeight + top) / 2 : from, from, at: from + long }
  })
}

export function where(beats: readonly Beat[], y: number): Now {
  let i = beats.findLastIndex(b => y >= b.own)
  if (i < 0) i = 0
  const { flight, loop, from, at } = beats[i]!
  if (!flight || y >= at) return { beat: i, segment: loop, frame: 0 }
  return { beat: i, segment: flight, frame: clamp((y - from) / (at - from)) * (flight.frames - 1) }
}

/** The scroll position of a frame of a beat's flight. */
export const placeOf = ({ flight, from, at }: Beat, frame: number) => (flight ? from + ((at - from) * frame) / (flight.frames - 1) : at)
