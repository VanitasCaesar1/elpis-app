// Persona's expressions, from react-native-tabcn-persona (MIT): a few numbers per eye and a few for
// the whole face, so going from one to the next is a blend of numbers.

export interface EyePose {
  open: number
  size: number
  smile: number
  inner: number
  outer: number
  flat: number
}

export interface FacePose {
  left: EyePose
  right: EyePose
  glow: number
  tilt: number
  nod: number
  lookX: number
  lookY: number
  pulse: number
  rate: number
  orbit: number
  ping: number
  shut: number
  shake: number
}

const EYE: EyePose = { open: 1, size: 1, smile: 0, inner: 0, outer: 0, flat: 0 }

function face(eyes: Partial<EyePose>, whole: Partial<Omit<FacePose, 'left' | 'right'>> = {}, left: Partial<EyePose> = {}, right: Partial<EyePose> = {}): FacePose {
  return {
    left: { ...EYE, ...eyes, ...left },
    right: { ...EYE, ...eyes, ...right },
    glow: 0.75, tilt: 0, nod: 0, lookX: 0, lookY: 0, pulse: 0, rate: 1, orbit: 0, ping: 0, shut: 0, shake: 0,
    ...whole,
  }
}

export const EXPRESSIONS = {
  neutral: face({}),
  happy: face({ smile: 1, size: 1.06 }, { glow: 0.95, tilt: 0.06, nod: 0.07 }),
  surprised: face({ open: 1.3, size: 1.16 }, { glow: 1, nod: 0.1 }),
  sad: face({ outer: 0.5, open: 0.92, size: 0.95 }, { glow: 0.4, nod: -0.15, lookY: 0.6 }),
  annoyed: face({ inner: 0.55, flat: 0.12 }, { glow: 0.6, nod: -0.04 }),
  sleepy: face({ flat: 0.6, size: 0.98 }, { glow: 0.3, tilt: 0.1, nod: -0.12, lookY: 0.3, pulse: 0.12, rate: 0.25 }),
  curious: face({}, { glow: 0.85, tilt: 0.17, lookX: 0.5 }, { open: 1.12, size: 1.1 }, { open: 0.86, flat: 0.2, size: 0.96 }),
  thinking: face({ flat: 0.18 }, { glow: 0.7, tilt: -0.08, lookX: -0.6, lookY: -0.6, pulse: 0.2, rate: 0.55 }),
  listening: face({ open: 1.05 }, { glow: 0.85, tilt: 0.05, pulse: 0.16, rate: 0.75 }),
  speaking: face({}, { glow: 0.82, pulse: 0.3, rate: 3.4 }),
  loading: face({ open: 0.96 }, { glow: 0.8, nod: 0.04, pulse: 0.06, rate: 0.7, orbit: 1 }),
  notify: face({ open: 1.1, size: 1.04 }, { glow: 0.9, tilt: -0.07, lookX: 0.55, lookY: -0.45, pulse: 0.08, rate: 0.9, ping: 1 }),
  asleep: face({ size: 0.96 }, { glow: 0.22, tilt: 0.16, nod: -0.22, lookY: 0.4, pulse: 0.1, rate: 0.2, shut: 1 }),
  alert: face({ open: 1.4, size: 1.12 }, { glow: 1, nod: 0.16, pulse: 0.22, rate: 5.2, shake: 0.018 }),
} as const satisfies Record<string, FacePose>

export type Mood = keyof typeof EXPRESSIONS

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

const mixEye = (a: EyePose, b: EyePose, t: number): EyePose => ({
  open: lerp(a.open, b.open, t),
  size: lerp(a.size, b.size, t),
  smile: lerp(a.smile, b.smile, t),
  inner: lerp(a.inner, b.inner, t),
  outer: lerp(a.outer, b.outer, t),
  flat: lerp(a.flat, b.flat, t),
})

/** The pose `t` of the way from `a` to `b`. A spring's overshoot carries a little past `b`. */
export const mixFace = (a: FacePose, b: FacePose, t: number): FacePose => ({
  left: mixEye(a.left, b.left, t),
  right: mixEye(a.right, b.right, t),
  glow: lerp(a.glow, b.glow, t),
  tilt: lerp(a.tilt, b.tilt, t),
  nod: lerp(a.nod, b.nod, t),
  lookX: lerp(a.lookX, b.lookX, t),
  lookY: lerp(a.lookY, b.lookY, t),
  pulse: lerp(a.pulse, b.pulse, t),
  rate: lerp(a.rate, b.rate, t),
  orbit: lerp(a.orbit, b.orbit, t),
  ping: lerp(a.ping, b.ping, t),
  shut: lerp(a.shut, b.shut, t),
  shake: lerp(a.shake, b.shake, t),
})
