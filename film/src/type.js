import * as THREE from 'three'
import glyphs from './glyphs.json'
import { surface } from './shade.js'
import { CAST, SOLO } from './engine.js'
import { board } from './tex.js'

const FONT = { 600: '600 200px Archivo', 540: '540 200px Archivo', '900w': 'expanded 900 200px Archivo' }
const ruler = document.createElement('canvas').getContext('2d')
/** Where every letter of a line starts, in ems, kerned as the browser kerns it. */
export function spots(text, face = '600', tight = -0.036) {
  ruler.font = FONT[face]
  ruler.fontKerning = 'normal'
  const xs = []
  for (let i = 0; i <= text.length; i++) xs.push(ruler.measureText(text.slice(0, i)).width / 200 + i * tight)
  return { xs, width: xs[text.length] - tight }
}

function shape(ch, face) {
  const p = new THREE.ShapePath()
  let x = 0, y = 0
  // As a solid seen from low down an i's own body fills the gap under its dot: the dot sits a little higher.
  const list = ch === 'i' && face === '540' ? glyphs[face][ch].d.map(([op, ...a]) => [op, ...a.map((v, k) => (k % 2 && v > 0.6 ? v + 0.035 : v))]) : glyphs[face][ch].d
  for (const [op, ...a] of list) {
    if (op === 'm') p.moveTo(a[0], a[1])
    else if (op === 'l') p.lineTo(a[0], a[1])
    else if (op === 'q') {
      for (let i = 0; i < a.length - 2; i += 2) {
        const isLast = i >= a.length - 4, ex = isLast ? a[i + 2] : (a[i] + a[i + 2]) / 2, ey = isLast ? a[i + 3] : (a[i + 1] + a[i + 3]) / 2
        p.quadraticCurveTo(a[i], a[i + 1], ex, ey)
      }
    } else if (op === 'c' && a.length === 6) p.bezierCurveTo(...a)
    if (a.length) { x = a[a.length - 2]; y = a[a.length - 1] }
  }
  return p.toShapes(true)
}
const solids = {}
/** One letter as a solid, one em tall, `deep` ems thick, its face at z 0 and its body behind. */
export function letter(ch, face = '600', deep = 0.2, bevel = 0.012, smooth = 8) {
  const key = `${ch}|${face}|${deep}|${bevel}|${smooth}`
  if (solids[key]) return solids[key]
  const g = new THREE.ExtrudeGeometry(shape(ch, face), { depth: Math.max(0.0001, deep - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: bevel > 0 ? 3 : 0, curveSegments: smooth })
  g.translate(0, 0, bevel - deep)
  return (solids[key] = g)
}
/** A line of solid letters, each its own mesh, in a group whose origin is the line's middle (or left end) on the baseline. */
export function solidLine(text, { size = 1, face = '600', deep = 0.2, bevel = 0.012, tight = -0.036, align = 'center', material, smooth = 8 }) {
  const group = new THREE.Group(), { xs, width } = spots(text, face, tight), x0 = align === 'center' ? -width / 2 : align === 'right' ? -width : 0
  const list = [...text].map((ch, i) => {
    if (ch === ' ') return null
    const m = new THREE.Mesh(letter(ch, face, deep, bevel, smooth), material)
    m.layers.enable(CAST)
    m.userData.x = (x0 + xs[i]) * size
    m.position.x = m.userData.x
    m.scale.setScalar(size)
    group.add(m)
    return m
  })
  return { group, letters: list.filter(Boolean), all: list, width: width * size, xs: xs.map(x => (x0 + x) * size) }
}

/** Flat words drawn sharp and hung in the world, a sheet for every word. `size` is one em in units. */
export function flatWords(text, { size = 1, weight = 580, stretch = 'normal', ink = '#ffffff', tight = -0.036, leading = 1.06, align = 'left', px = 220, gain = 1, lit = false, family = 'Archivo', solo = true, gap = 0.05 } = {}) {
  const rows = text.split('\n'), font = `${stretch} ${weight} ${px}px ${family}`
  ruler.font = font
  ruler.fontKerning = 'normal'
  // Letters sit close; the spaces between words keep their width.
  const room = r => (r.split(' ').length - 1) * gap * px
  const pad = Math.ceil(px * 0.12), widths = rows.map(r => ruler.measureText(r).width + r.length * tight * px + room(r))
  const W = Math.ceil(Math.max(...widths)) + pad * 2, rowH = Math.ceil(px * leading), H = rowH * rows.length + pad * 2
  const b = board(W, H), c = b.brush, group = new THREE.Group(), words = []
  c.font = font; c.fontKerning = 'normal'; c.fillStyle = '#fff'; c.textBaseline = 'alphabetic'
  const k = size / px, wide = Math.max(...widths), base = px * 0.82
  const uniforms = { uInk: { value: new THREE.Vector3() }, uMap: { value: b.texture } }
  { const col = new THREE.Color(ink); uniforms.uInk.value.set(col.r * gain, col.g * gain, col.b * gain) }
  rows.forEach((row, r) => {
    const y = pad + r * rowH + base, off = align === 'center' ? (wide - widths[r]) / 2 : align === 'right' ? wide - widths[r] : 0
    const at = i => ruler.measureText(row.slice(0, i)).width + i * tight * px + room(row.slice(0, i))
    for (let i = 0; i < row.length; i++) if (row[i] !== ' ') c.fillText(row[i], pad + off + at(i), y)
    let i = 0
    for (const word of row.split(' ')) {
      const x0 = pad + off + at(i) - px * 0.05, x1 = pad + off + at(i + word.length) + px * 0.07, y0 = pad + r * rowH - px * 0.06, y1 = y0 + px * 1.16
      const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv
      for (let v = 0; v < 4; v++) uv.setXY(v, (uv.getX(v) ? x1 : x0) / W, 1 - (uv.getY(v) ? y0 : y1) / H)
      const own = { uShow: { value: 1 }, uCut: { value: -1 } }
      const m = new THREE.Mesh(g, surface({
        uniforms: { ...uniforms, ...own }, blend: true, two: true, fragHead: 'uniform sampler2D uMap; uniform vec3 uInk; uniform float uShow, uCut;',
        skin: `s.alpha=texture2D(uMap,vUv).a*uShow; ${lit ? 's.albedo=uInk; s.rough=.7;' : 's.flat_=1.; s.emit=uInk; s.fog=0.;'}`,
      }))
      m.scale.set((x1 - x0) * k, (y1 - y0) * k, 1)
      const home = new THREE.Vector3((((x0 + x1) / 2) - pad - (align === 'center' ? wide / 2 : align === 'right' ? wide : 0)) * k, (rows.length * rowH / 2 - ((y0 + y1) / 2 - pad)) * k, 0)
      m.position.copy(home)
      m.userData = { home, row: r }
      if (solo) m.layers.set(SOLO)
      group.add(m)
      words.push({ mesh: m, home, row: r, set show(x) { own.uShow.value = x; m.visible = x > 0.002 } })
      i += word.length + 1
    }
  })
  b.done()
  return { group, words, ink: uniforms.uInk.value, width: wide * k, height: rows.length * rowH * k }
}
