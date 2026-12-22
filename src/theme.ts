/** Everything is drawn on a phone 390 points wide and scaled to the one in the hand. */
let unit = 1
export const u = (points: number) => points * unit

/** The phone's screen, in real points, and the parts of it the island and the home bar take, on the 390 point phone. */
export const screen = { width: 390, height: 844, tall: 844, top: 47, bottom: 34 }

/** Call once, before anything is drawn. */
export function fitTo(size: { width: number; height: number }) {
  unit = Math.min(size.width, size.height) / 390
  screen.width = u(390)
  screen.height = Math.max(size.width, size.height)
  screen.tall = screen.height / unit
}

export function clearOf(insets: { top: number; bottom: number }) {
  screen.top = insets.top / unit
  screen.bottom = insets.bottom / unit
}

/** Real points back to the 390 point phone. */
export const fromPoints = (points: number) => points / unit

/** `#RRGGBB` as the 0xRRGGBBAA number the views take. */
export const paint = (hex: string, alpha = 1) =>
  Number.parseInt(hex.slice(1), 16) * 256 + Math.round(alpha * 255)

export const STAGE = '#0C0B12'
export const CHIP = '#2B2935'
export const SAY = '#F6F4FA'
export const HUSH = '#A9A5B8'
export const INK = '#17131F'
export const PAPER = '#FFFFFF'
export const GLIDE = '#ECEAF1'
export const SUN = '#FFD23F'
export const SUN_INK = '#2A1D00'

export const SHADE = { opacity: 0.32, blur: 26, y: 10 }

/** The big, narrow, black letters Elpis speaks in. */
export const huge = (size: number) =>
  ({ size: u(size), weight: 900, stretch: 62, tracking: -0.025, leading: 0.88, balanced: true, shrink: 0.5 }) as const

/** How light a colour is, 0 to 1. */
function lightness(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(c => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** Whether light text reads better on this colour than dark text. */
export const isDark = (hex: string) => lightness(hex) < 0.3
/** Whether it can hardly be told from white. */
export const isPale = (hex: string) => lightness(hex) > 0.82
