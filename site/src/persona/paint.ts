// Persona on a canvas. Her gradients are made once and stretched over whatever they fill: in Safari, making
// one costs more than painting with it. Their colours are react-native-tabcn-persona's light set (MIT), as
// the app paints her.

import { bodyScene, type Dot, headScene, motes, type Outline, type Oval, poseOf, type SceneInput } from './scene.ts'

/** The part of the drawing she can be seen in, in the drawing's units. Her host is the whole of it. */
const FRAME = { x: -60, y: -60, width: 1000, foot: 930, bareFoot: 740 }
export const DRAWING = { x: -160, y: -160, width: 1200, height: 1260 }

type Stop = readonly [offset: number, color: string, opacity?: number]

const fadeOut = (color: string): Stop => [1, color, 0]

/** Down the box it fills. */
const DOWN = [0, 0, 0, 1] as const
/** Out from the middle of a circle, to its edge. */
const ROUND = [0, 0, 1] as const

/** Where each runs, as shares of the box or circle it fills (from x y to x y, or a middle x y and how far), and its stops. */
const INKS = {
  aura: [ROUND, [[0, '#ffb3a8', 0.85], [0.12, '#ffb3a8', 0.74], [0.25, '#ffb3a8', 0.6], [0.35, '#ffb3a8', 0.47], [0.45, '#ffb3a8', 0.34], [0.55, '#ffb3a8', 0.23], [0.65, '#ffb3a8', 0.14], [0.74, '#ffb3a8', 0.08], [0.82, '#ffb3a8', 0.04], [0.91, '#ffb3a8', 0.012], fadeOut('#ffb3a8')]],
  headBase: [DOWN, [[0, '#d6b6cf'], [0.15, '#c47aa2'], [0.45, '#f56c70'], [0.55, '#f56c70'], [0.75, '#ff8a3e'], [1, '#ffd422']]],
  headRim: [[0.5, 0.44, 0.58], [[0, '#ffd6d6', 0], [0.6, '#ffd6d6', 0], [0.82, '#ffd6d6', 0.32], [1, '#ffd6d6', 0.8]]],
  headJaw: [[0.5, 1, 0.36], [[0, '#ffd422'], [0.5, '#ffd422', 0.5], fadeOut('#ffd422')]],
  faceGlow: [[0.5, 0.5, 0.5], [[0, '#ff4f66', 0.7], [0.45, '#ff4f66', 0.42], [0.75, '#ff4f66', 0.14], fadeOut('#ff4f66')]],
  bloom: [ROUND, [[0, '#ffffff', 0.9], [0.5, '#ffffff', 0.7], [0.72, '#ffffff', 0.26], fadeOut('#ffffff')]],
  mote: [ROUND, [[0, '#f58aa0'], [0.55, '#f58aa0', 0.85], fadeOut('#f58aa0')]],
  bodyBase: [DOWN, [[0, '#ff8a32'], [0.33, '#ff8a32'], [0.47, '#d27d6e'], [0.61, '#b89a92'], [0.73, '#adb5c0'], [0.88, '#cde2de'], [1, '#cde2de']]],
  bodyLeft: [[0.18, 0.62, 0.44], [[0, '#9e90d0', 0.95], [0.45, '#9e90d0', 0.65], [0.75, '#a3bde2', 0.3], fadeOut('#a3bde2')]],
  bodyRight: [[0.82, 0.62, 0.4], [[0, '#9e90d0', 0.5], [0.5, '#a3bde2', 0.3], fadeOut('#a3bde2')]],
  bodySage: [[0.63, 0.62, 0.3], [[0, '#c6c47a', 0.95], [0.5, '#c6c47a', 0.45], fadeOut('#c6c47a')]],
  bodyBlue: [[0.22, 0.82, 0.34], [[0, '#a3bde2', 0.85], [0.5, '#a3bde2', 0.4], fadeOut('#a3bde2')]],
  bodyNeck: [[0.5, 0.4, 0.36], [[0, '#ff8a32', 0.95], [0.45, '#ff8a32', 0.6], [0.8, '#d27d6e', 0.15], fadeOut('#d27d6e')]],
  bodyEdge: [DOWN, [[0, '#ffe066', 0.75], [0.28, '#ffe066', 0.75], [0.42, '#ece6f8'], [0.62, '#ece6f8', 0.7], [0.8, '#ece6f8', 0.15], fadeOut('#ece6f8')]],
  // What is taken away of her below the chest, down to nothing at the foot.
  gone: [DOWN, [[0, '#000000', 0], [0.25, '#000000', 0.1], [0.5, '#000000', 0.38], [0.75, '#000000', 0.8], [0.9, '#000000', 0.96], [1, '#000000']]],
} satisfies Record<string, readonly [readonly number[], readonly Stop[]]>

type Ink = keyof typeof INKS

/** Where she begins to melt away. */
const CHEST = 700

/** The light along the body's edge: strokes over one another, widest first, that add up to a soft band. */
const EDGE_WIDTHS = [32, 28, 24, 20, 16, 12, 8, 4]

/** She has no more pixels than this. Scaled up from there she is still soft where she was soft. */
const MOST = 3e6

let inks: Record<Ink, CanvasGradient> | undefined

function mix(c: CanvasRenderingContext2D) {
  const made = Object.entries(INKS).map(([name, [where, stops]]) => {
    const [x, y, a, b] = where as readonly number[] as [number, number, number, number?]
    const ink = b === undefined ? c.createRadialGradient(x, y, 0, x, y, a) : c.createLinearGradient(x, y, a, b)
    for (const [offset, color, opacity = 1] of stops as readonly Stop[]) {
      ink.addColorStop(offset, color + Math.round(opacity * 255).toString(16).padStart(2, '0'))
    }
    return [name, ink]
  })
  return Object.fromEntries(made) as Record<Ink, CanvasGradient>
}

interface Box { x: number; y: number; width: number; height: number }

/** The box round a closed curve through the middles of an outline's sides. */
function boxOf(outline: Outline): Box {
  const span = (axis: 0 | 1): [number, number] => {
    let lo = Infinity
    let hi = -Infinity
    let was = outline.at(-1)![axis]
    outline.forEach((p, i) => {
      const at = p[axis]
      const a = (was + at) / 2
      const b = (at + outline[(i + 1) % outline.length]![axis]) / 2
      // Where the curve turns back between the two middles, it goes past them both.
      const far = (at - a) * (b - at) < 0 ? (a * b - at * at) / (a - 2 * at + b) : a
      lo = Math.min(lo, a, far)
      hi = Math.max(hi, a, far)
      was = at
    })
    return [lo, hi]
  }
  const [left, right] = span(0)
  const [top, bottom] = span(1)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export interface DrawingOptions {
  /** The head alone, with no neck or shoulders. */
  bare?: boolean
  /** The light behind her, which she has unless told not to. */
  aura?: boolean
}

export interface Drawing {
  readonly el: HTMLCanvasElement
  paint(input: SceneInput): void
  /** Told the size of the box she is in. */
  resize(width: number, height: number): void
}

export function createDrawing({ bare = false, aura = true }: DrawingOptions = {}): Drawing {
  const el = document.createElement('canvas')
  const c = el.getContext('2d')!
  const ink = (inks ??= mix(c))
  const foot = bare ? FRAME.bareFoot : FRAME.foot
  const share = { width: FRAME.width / DRAWING.width, height: (foot - FRAME.y) / DRAWING.height }
  const percent = (v: number): string => `${v * 100}%`
  el.setAttribute('aria-hidden', 'true')
  Object.assign(el.style, {
    position: 'absolute',
    left: percent((FRAME.x - DRAWING.x) / DRAWING.width),
    top: percent((FRAME.y - DRAWING.y) / DRAWING.height),
    width: percent(share.width),
    height: percent(share.height),
  })
  let shown: SceneInput | undefined
  let isFitted = false
  let timer = 0

  /** Drawing with this box as the unit: ink made to run from 0 to 1 runs across it. */
  const over = ({ x, y, width, height }: Box): void => {
    const k = el.width / FRAME.width
    c.setTransform(k * width, 0, 0, k * height, k * (x - FRAME.x), k * (y - FRAME.y))
  }
  const plain = (): void => over({ x: 0, y: 0, width: 1, height: 1 })

  const trace = (outline: Outline): void => {
    let was = outline.at(-1)!
    c.moveTo((was[0] + outline[0]![0]) / 2, (was[1] + outline[0]![1]) / 2)
    for (let i = 0; i < outline.length; i++) {
      was = outline[i]!
      const next = outline[(i + 1) % outline.length]!
      c.quadraticCurveTo(was[0], was[1], (was[0] + next[0]) / 2, (was[1] + next[1]) / 2)
    }
    c.closePath()
  }
  const fill = (outline: Outline, names: readonly Ink[], alpha = 1): void => {
    plain()
    c.beginPath()
    trace(outline)
    over(boxOf(outline))
    c.globalAlpha = alpha
    for (const name of names) {
      c.fillStyle = ink[name]
      c.fill()
    }
  }
  const light = (name: Ink, { x, y, rx, ry }: Oval, alpha: number): void => {
    over({ x, y, width: rx, height: ry })
    c.beginPath()
    c.arc(0, 0, 1, 0, Math.PI * 2)
    c.globalAlpha = alpha
    c.fillStyle = ink[name]
    c.fill()
  }
  const dots = (list: readonly Dot[]): void => {
    plain()
    c.beginPath()
    for (const { x, y, r, hole } of list) {
      c.moveTo(x + r, y)
      c.arc(x, y, r, 0, Math.PI * 2)
      if (!hole) continue
      c.moveTo(x + hole, y)
      c.arc(x, y, hole, 0, Math.PI * 2, true)
    }
  }
  const white = (alpha = 1): void => {
    c.globalAlpha = alpha
    c.fillStyle = '#fff'
    c.fill()
  }

  function paint(input: SceneInput): void {
    shown = input
    const pose = poseOf(input)
    const head = headScene(input, pose)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, el.width, el.height)
    if (aura) light('aura', head.aura, head.glow)
    if (!bare) {
      const { body, edge } = bodyScene(input, pose)
      fill(body, ['bodyBase', 'bodyLeft', 'bodyRight', 'bodySage', 'bodyBlue', 'bodyNeck'])
      plain()
      c.beginPath()
      trace(edge)
      // As wide as it is high, so the strokes keep their shape.
      const { y, height } = boxOf(edge)
      over({ x: 0, y, width: height, height })
      c.globalAlpha = 0.08
      c.lineJoin = 'round'
      c.strokeStyle = ink.bodyEdge
      for (const width of EDGE_WIDTHS) {
        c.lineWidth = width / height
        c.stroke()
      }
      over({ x: FRAME.x, y: CHEST, width: FRAME.width, height: foot - CHEST })
      c.globalAlpha = 1
      c.globalCompositeOperation = 'destination-out'
      c.fillStyle = ink.gone
      // On past the foot: the last row of pixels may be only partly hers.
      c.fillRect(0, 0, 1, 2)
      c.globalCompositeOperation = 'source-over'
    }
    dots(head.behind)
    white(0.55)
    fill(head.head, ['headBase'])
    fill(head.face, ['faceGlow'], head.glow)
    fill(head.head, ['headRim', 'headJaw'])
    for (const eye of head.blooms) light('bloom', eye, head.glow)
    plain()
    c.beginPath()
    head.eyes.forEach(trace)
    white()
    dots(head.before)
    if (!bare) {
      // The dots' own red light, as two faint rims round them.
      c.strokeStyle = '#ff4f66'
      for (const [width, alpha] of [[20, 0.18], [9, 0.3]] as const) {
        c.lineWidth = width
        c.globalAlpha = alpha
        c.stroke()
      }
    }
    white()
    // A little over each mote's own size: the ink's soft edge stands for a blur.
    if (!bare) for (const { x, y, r } of motes(input, pose)) light('mote', { x, y, rx: r * 1.35, ry: r * 1.35 }, 0.85)
  }

  return {
    el,
    paint,
    resize(width, height) {
      const w = width * share.width
      const h = height * share.height
      if (!w || !h) return
      const k = Math.min(Math.max(devicePixelRatio, 2), Math.sqrt(MOST / (w * h)))
      const fit = (): void => {
        isFitted = true
        el.width = Math.round(w * k)
        el.height = Math.round(h * k)
        if (shown) paint(shown)
      }
      clearTimeout(timer)
      const change = (w * k) / el.width
      // While she is being scaled her pixels are too, and she is sharp again once that is over.
      if (isFitted && change > 0.6 && change < 1.4) timer = window.setTimeout(fit, 200)
      else fit()
    },
  }
}
