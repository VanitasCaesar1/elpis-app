// Persona's side of the tab bar: the white square she sits in, which walks through five frames into the ask bar.
// Ported from `app/src/stage/motion.ts`.
import { clamp, curve } from './spring.ts'

/** On a phone with a home bar everything sits this much higher. */
const LOW = 6
const STEPS = [0, 0.26, 0.5, 0.7, 1]
const X = curve(STEPS, [310, 268, 170, 14, 14])
/** Measured up from the bottom edge. */
const UP = curve(STEPS, [82, 68, 12, -16, 74])
const W = curve(STEPS, [66, 108, 206, 362, 362])
const H = curve(STEPS, [66, 50, 12, 58, 58])
const R = curve(STEPS, [33, 25, 6, 29, 29])
/** How far she has ducked behind the bar while it slips along the edge. */
const DUCK = curve([0, 0.12, 0.46, 0.72, 1], [0, 0.04, 1, 1, 0])

/** Her drawing's box. Her head is 36.1% of its height, 53px as the film draws it. */
export const HER = { width: 140, height: 147, above: 125 }

export interface Dock { dock: HTMLElement; warm: HTMLElement; face: HTMLElement; her: HTMLElement; ask: HTMLElement }

/** `p` is how far the bar has walked, `glow` how far her warm light has run along it. */
export function placeDock({ dock, warm, face, her, ask }: Dock, p: number, glow: number, isAsking: boolean) {
  const at = clamp(p)
  const w = W(at), h = H(at), x = X(at), y = 844 - UP(at) - LOW, r = R(at)
  Object.assign(dock.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, borderRadius: `${r}px` })
  warm.style.transform = `scaleX(${clamp(glow, 0.001, 1.04)})`
  warm.style.opacity = `${clamp((at - 0.8) / 0.15)}`

  // She stands behind the bar's lower edge, ducks under it, and comes back up by the text field.
  const isLeft = at >= 0.7
  const width = Math.min(w, 104), height = isLeft ? 120 : 108
  const mask = w > width + 1 ? 'linear-gradient(90deg,#000 66%,transparent)' : 'none'
  Object.assign(face.style, {
    left: `${isLeft ? x : x + (w - width) / 2}px`, top: `${y + h - height}px`, width: `${width}px`, height: `${height}px`,
    borderRadius: `0 0 ${r}px ${r}px`, maskImage: mask,
  })
  face.style.setProperty('-webkit-mask-image', mask)
  Object.assign(her.style, { left: `${(width - HER.width) / 2}px`, top: `${height - HER.above}px` })
  her.style.transform = `translateY(${DUCK(at) * height}px) scale(${isLeft ? 100 / 90 : 1})`

  const shown = clamp((at - 0.76) / 0.2)
  ask.style.opacity = `${shown}`
  // Reachable as soon as it is asked for, so the field can take focus before it can be seen.
  ask.style.visibility = isAsking || shown ? 'visible' : 'hidden'
}

/** The tabs fold into their right end while she is being asked. `t` is 1 when they are all out. */
export function placeTabs(tabs: HTMLElement, t: number) {
  const out = clamp(t)
  tabs.style.clipPath = out > 0.999 ? 'none' : `inset(0 0 0 ${288 * (1 - out)}px round 33px)`
  tabs.style.opacity = `${clamp((out - 0.12) * 4)}`
  tabs.style.visibility = out < 0.02 ? 'hidden' : 'visible'
}
