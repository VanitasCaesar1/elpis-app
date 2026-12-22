/**
 * Turns an icon Claude drew (the inside of a 32 by 30 SVG) into plain shapes for the native side.
 * The text is untrusted: only shapes and paint are read, and the work is bounded.
 */
export interface IconShape {
  d: string
  /** `#RRGGBB`, or null for none. */
  fill: string | null
  stroke: string | null
  strokeWidth: number
  lineCap: 'butt' | 'round' | 'square'
  lineJoin: 'miter' | 'round' | 'bevel'
  opacity: number
  fillRule: 'nonzero' | 'evenodd'
  dash: number[]
  /** `[a, b, c, d, e, f]`, as in SVG's matrix(). */
  transform: Matrix
}

type Matrix = [number, number, number, number, number, number]
type Attrs = Map<string, string>
interface Node { name: string; attrs: Attrs; children: Node[] }
interface Paint extends Omit<IconShape, 'd'> { fillOpacity: number; strokeOpacity: number }

const MAX_SHAPES = 200
const MAX_LENGTH = 20_000
const DOT = 'M5 15a11 11 0 1 0 22 0a11 11 0 1 0 -22 0z'

const START: Paint = {
  fill: '#000000', stroke: null, strokeWidth: 1, lineCap: 'butt', lineJoin: 'miter', opacity: 1,
  fillRule: 'nonzero', dash: [], transform: [1, 0, 0, 1, 0, 0], fillOpacity: 1, strokeOpacity: 1,
}

/** Reads the markup into a tree, or null when it isn't well formed. */
function parse(text: string): Node | null {
  const root: Node = { name: 'svg', attrs: new Map(), children: [] }
  const open = [root]
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/([A-Za-z_][\w.:-]*)\s*>|<([A-Za-z_][\w.:-]*)|([^<]+)/y
  const attr = /\s+([A-Za-z_:][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y
  const close = /\s*(\/?)>/y
  let at = 0
  while (at < text.length) {
    token.lastIndex = at
    const m = token.exec(text)
    if (!m) return null
    at = token.lastIndex
    const [, ending, starting] = m
    if (ending) {
      if (open.length === 1 || open.pop()!.name !== ending) return null
    } else if (starting) {
      const node: Node = { name: starting, attrs: new Map(), children: [] }
      for (;;) {
        attr.lastIndex = at
        const a = attr.exec(text)
        if (!a) break
        if (node.attrs.has(a[1]!)) return null
        node.attrs.set(a[1]!, a[2] ?? a[3] ?? '')
        at = attr.lastIndex
      }
      close.lastIndex = at
      const end = close.exec(text)
      if (!end) return null
      at = close.lastIndex
      open.at(-1)!.children.push(node)
      if (!end[1]) open.push(node)
    }
  }
  return open.length === 1 ? root : null
}

const NAMED: Record<string, string> = Object.fromEntries(
  ('black:000000 white:FFFFFF red:FF0000 green:008000 blue:0000FF yellow:FFFF00 orange:FFA500 purple:800080 pink:FFC0CB brown:A52A2A ' +
    'gray:808080 grey:808080 silver:C0C0C0 gold:FFD700 navy:000080 teal:008080 olive:808000 maroon:800000 lime:00FF00 aqua:00FFFF ' +
    'cyan:00FFFF magenta:FF00FF fuchsia:FF00FF coral:FF7F50 salmon:FA8072 tomato:FF6347 crimson:DC143C indigo:4B0082 violet:EE82EE ' +
    'orchid:DA70D6 plum:DDA0DD khaki:F0E68C beige:F5F5DC ivory:FFFFF0 tan:D2B48C chocolate:D2691E sienna:A0522D peru:CD853F ' +
    'turquoise:40E0D0 skyblue:87CEEB steelblue:4682B4 royalblue:4169E1 dodgerblue:1E90FF forestgreen:228B22 seagreen:2E8B57 ' +
    'darkgreen:006400 darkblue:00008B darkred:8B0000 darkorange:FF8C00 darkgray:A9A9A9 darkgrey:A9A9A9 lightgray:D3D3D3 ' +
    'lightgrey:D3D3D3 lightblue:ADD8E6 lightgreen:90EE90 hotpink:FF69B4 deeppink:FF1493 orangered:FF4500 goldenrod:DAA520 ' +
    'firebrick:B22222 slategray:708090 lavender:E6E6FA wheat:F5DEB3 mint:98FF98 whitesmoke:F5F5F5 rebeccapurple:663399')
    .split(' ').map((pair) => pair.split(':')).map(([name, hex]) => [name, '#' + hex]),
)

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')

/** A colour and how see-through it is. Undefined when it can't be read, so what was there stays. */
function colour(value: string, current: string): { hex: string | null; alpha: number } | undefined {
  const v = value.trim().toLowerCase()
  if (v === 'none' || v === 'transparent') return { hex: null, alpha: 1 }
  if (v === 'currentcolor') return { hex: current.toUpperCase(), alpha: 1 }
  if (Object.prototype.hasOwnProperty.call(NAMED, v)) return { hex: NAMED[v]!, alpha: 1 }
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v)?.[1]
  if (hex) {
    const long = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex
    return { hex: '#' + long.slice(0, 6).toUpperCase(), alpha: long.length === 8 ? parseInt(long.slice(6), 16) / 255 : 1 }
  }
  const rgb = /^rgba?\(([^()]*)\)$/.exec(v)?.[1]?.split(/[\s,/]+/).filter(Boolean)
  if (!rgb || (rgb.length !== 3 && rgb.length !== 4)) return undefined
  const parts = rgb.map((p, i) => (p.endsWith('%') ? (Number(p.slice(0, -1)) / 100) * (i < 3 ? 255 : 1) : Number(p)))
  if (!parts.every(Number.isFinite)) return undefined
  return { hex: ('#' + parts.slice(0, 3).map(hex2).join('')).toUpperCase(), alpha: clamp01(parts[3] ?? 1) }
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(px)?$/i
function number(value: string | undefined): number | undefined {
  const v = value?.trim()
  if (!v || !NUMBER.test(v)) return undefined
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : undefined
}
const fraction = (value: string | undefined) => {
  const v = value?.trim()
  const n = v?.endsWith('%') ? number(v.slice(0, -1)) : number(v)
  return n === undefined ? undefined : clamp01(v!.endsWith('%') ? n / 100 : n)
}
const list = (value: string) => {
  const parts = value.split(/[\s,]+/).filter(Boolean).map((p) => number(p))
  return parts.every((n) => n !== undefined) ? (parts as number[]) : undefined
}

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
]

/** The matrix of a transform attribute, or undefined when it can't be read. */
function matrix(value: string): Matrix | undefined {
  const step = /[\s,]*(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)[\s,]*/y
  let out: Matrix = [1, 0, 0, 1, 0, 0]
  const text = value.trim()
  while (step.lastIndex < text.length) {
    const m = step.exec(text)
    const v = m && list(m[2]!)
    if (!m || !v) return undefined
    const [a = 0, b, c] = v
    const n = v.length
    const turn = (a * Math.PI) / 180
    const kind = m[1]!
    if (kind === 'matrix' && n === 6) out = multiply(out, v as Matrix)
    else if (kind === 'translate' && (n === 1 || n === 2)) out = multiply(out, [1, 0, 0, 1, a, b ?? 0])
    else if (kind === 'scale' && (n === 1 || n === 2)) out = multiply(out, [a, 0, 0, b ?? a, 0, 0])
    else if (kind === 'rotate' && (n === 1 || n === 3)) {
      const [x, y] = [b ?? 0, c ?? 0]
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
      out = multiply(out, [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y])
    } else if (kind === 'skewX' && n === 1) out = multiply(out, [1, 0, Math.tan(turn), 1, 0, 0])
    else if (kind === 'skewY' && n === 1) out = multiply(out, [1, Math.tan(turn), 0, 1, 0, 0])
    else return undefined
  }
  return out
}

/** What a node's own attributes do to the paint it inherited. */
function paint(from: Paint, attrs: Attrs, current: string): Paint {
  const out = { ...from }
  for (const [name, value] of attrs) {
    if (name === 'fill' || name === 'stroke') {
      const c = colour(value, current)
      if (!c) continue
      out[name] = c.hex
      if (c.alpha < 1) out[name === 'fill' ? 'fillOpacity' : 'strokeOpacity'] = c.alpha
    } else if (name === 'stroke-width') {
      const n = number(value)
      if (n !== undefined && n >= 0) out.strokeWidth = n
    } else if (name === 'stroke-linecap') {
      if (value === 'butt' || value === 'round' || value === 'square') out.lineCap = value
    } else if (name === 'stroke-linejoin') {
      if (value === 'miter' || value === 'round' || value === 'bevel') out.lineJoin = value
    } else if (name === 'fill-rule') {
      if (value === 'nonzero' || value === 'evenodd') out.fillRule = value
    } else if (name === 'stroke-dasharray') {
      const d = value.trim() === 'none' ? [] : list(value)
      if (d && d.length <= 32 && d.every((n) => n >= 0)) out.dash = d
    }
  }
  // Multiplied, not replaced: a group's opacity still applies to what is inside it.
  out.opacity *= fraction(attrs.get('opacity')) ?? 1
  out.fillOpacity *= fraction(attrs.get('fill-opacity')) ?? 1
  out.strokeOpacity *= fraction(attrs.get('stroke-opacity')) ?? 1
  const t = attrs.get('transform')
  const m = t === undefined ? undefined : matrix(t)
  if (m) out.transform = multiply(out.transform, m)
  return out
}

const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }

/** Whether path data is whole, so the native side never has to cope with half a command. */
function isPath(d: string) {
  const command = /[\s,]*([MLHVCSQTAZ])/iy
  const value = /[\s,]*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/iy
  const flag = /[\s,]*[01]/y
  let at = 0
  let first = true
  while (!/^[\s,]*$/.test(d.slice(at))) {
    command.lastIndex = at
    const c = command.exec(d)?.[1]?.toUpperCase()
    if (!c || (first && c !== 'M')) return false
    first = false
    at = command.lastIndex
    const takes = TAKES[c]!
    let sets = 0
    while (takes) {
      value.lastIndex = at
      if (!value.test(d)) break
      for (let i = 0; i < takes; i++) {
        const read = c === 'A' && (i === 3 || i === 4) ? flag : value
        read.lastIndex = at
        const m = read.exec(d)
        if (!m || !Number.isFinite(Number(m[0].replace(/^[\s,]+/, '')))) return false
        at = read.lastIndex
      }
      sets++
    }
    if (takes && !sets) return false
  }
  return !first
}

const round = (n: number) => Math.round(n * 1000) / 1000
const oval = (cx: number, cy: number, rx: number, ry: number) =>
  `M${round(cx - rx)} ${round(cy)}a${rx} ${ry} 0 1 0 ${round(rx * 2)} 0a${rx} ${ry} 0 1 0 ${round(-rx * 2)} 0z`

/** The outline of one shape element as path data, or undefined when it can't be drawn. */
function outline({ name, attrs }: Node): string | undefined {
  /** A missing coordinate is 0; one that can't be read spoils the shape. */
  const at = (key: string) => (attrs.has(key) ? number(attrs.get(key)) : 0)
  if (name === 'path') {
    const d = attrs.get('d')?.trim()
    return d && isPath(d) ? d : undefined
  }
  if (name === 'rect') {
    const [x, y, w, h] = [at('x'), at('y'), at('width'), at('height')]
    if (x === undefined || y === undefined || !w || !h || w < 0 || h < 0) return undefined
    const [a, b] = [number(attrs.get('rx')), number(attrs.get('ry'))]
    const rx = Math.min(w / 2, Math.max(0, a ?? b ?? 0))
    const ry = Math.min(h / 2, Math.max(0, b ?? a ?? 0))
    if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}z`
    const arc = (dx: number, dy: number) => `a${rx} ${ry} 0 0 1 ${dx} ${dy}`
    return `M${round(x + rx)} ${y}h${round(w - 2 * rx)}${arc(rx, ry)}v${round(h - 2 * ry)}${arc(-rx, ry)}h${round(2 * rx - w)}${arc(-rx, -ry)}v${round(2 * ry - h)}${arc(rx, -ry)}z`
  }
  if (name === 'circle' || name === 'ellipse') {
    const [cx, cy] = [at('cx'), at('cy')]
    const rx = number(attrs.get(name === 'circle' ? 'r' : 'rx'))
    const ry = name === 'circle' ? rx : number(attrs.get('ry'))
    return cx === undefined || cy === undefined || !rx || !ry || rx < 0 || ry < 0 ? undefined : oval(cx, cy, rx, ry)
  }
  if (name === 'line') {
    const [x1, y1, x2, y2] = [at('x1'), at('y1'), at('x2'), at('y2')]
    return x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined ? undefined : `M${x1} ${y1}L${x2} ${y2}`
  }
  const points = list(attrs.get('points') ?? '')
  if (!points || points.length < 4) return undefined
  return `M${points[0]} ${points[1]}L${points.slice(2, points.length - (points.length % 2)).join(' ')}${name === 'polygon' ? 'z' : ''}`
}

const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'])

/** `current` is what `currentColor` means, as `#RRGGBB`. */
export function parseIcon(svg: string | undefined, current = '#17131F'): IconShape[] {
  const text = svg ?? ''
  const root = text.length <= MAX_LENGTH ? parse(text) : null
  if (!root) {
    const { fillOpacity, strokeOpacity, ...plain } = START
    return [{ ...plain, d: DOT, fill: '#17131F' }]
  }
  const out: IconShape[] = []
  const add = (d: string, { fillOpacity, strokeOpacity, ...p }: Paint) => {
    const one = (shape: Partial<IconShape>, alpha: number) => {
      if (out.length < MAX_SHAPES) out.push({ ...p, d, ...shape, opacity: p.opacity * alpha })
    }
    if (p.fill && p.stroke && fillOpacity !== strokeOpacity) {
      // One opacity per shape, so a fill and an outline that differ become two.
      one({ stroke: null }, fillOpacity)
      one({ fill: null }, strokeOpacity)
    } else if (p.fill || p.stroke) {
      one({}, p.fill ? fillOpacity : strokeOpacity)
    }
  }
  // A list rather than recursion: nesting is as deep as the text wants it to be.
  const todo: [Node, Paint][] = root.children.map((n): [Node, Paint] => [n, START]).reverse()
  while (todo.length && out.length < MAX_SHAPES) {
    const [node, from] = todo.pop()!
    if (node.name !== 'g' && !SHAPES.has(node.name)) continue
    const worn = paint(from, node.attrs, current)
    if (node.name === 'g') {
      for (let i = node.children.length - 1; i >= 0; i--) todo.push([node.children[i]!, worn])
      continue
    }
    const d = outline(node)
    if (d && worn.transform.every(Number.isFinite)) add(d, worn)
  }
  return out
}
