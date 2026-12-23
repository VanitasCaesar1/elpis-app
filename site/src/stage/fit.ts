// Where the film's picture goes in the window. It fills it, except where that would cut off a phone or what is written beside it.
import type { Point, Quad } from '../phone/homography.ts'

export interface Fit { x: number; y: number; w: number; h: number }
interface Size { width: number; height: number }

/** The tall picture is for windows taller than this. */
export const TALL = 0.85
/** How much of the wide picture's width, and of the tall one's height, has to stay in sight. */
const WIDE_NEEDS = 0.74, TALL_NEEDS = 0.93
/** In the tall picture the phone's foot is here; the window's bottom edge never comes above it. */
const FOOT = 0.955

/** `pan` is where across the wide picture to look, 0 to 1. */
export function fit(cut: Size, W: number, H: number, pan = 0.5): Fit {
  const ratio = cut.width / cut.height
  if (ratio > 1) {
    const w = Math.min(Math.max(W, H * ratio), W / WIDE_NEEDS), h = w / ratio
    return { x: clamp(W / 2 - pan * w, W - w, 0), y: (H - h) / 2, w, h }
  }
  const h = Math.min(Math.max(H, W / ratio), H / TALL_NEEDS), w = h * ratio
  return { x: (W - w) / 2, y: clamp(H - FOOT * h, H - h, 0), w, h }
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** Eight fractions of the picture as four points in the window. */
export function quad(marks: readonly number[], { x, y, w, h }: Fit): Quad {
  const at = (i: number): Point => ({ x: x + marks[i]! * w, y: y + marks[i + 1]! * h })
  return [at(0), at(2), at(4), at(6)]
}
