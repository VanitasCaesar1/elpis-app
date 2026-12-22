import { LENGTH, clamp } from './ease.js'

// Persona is react-native-tabcn-persona, the same drawing the app uses. persona-core.js is loaded before this.
const { computeScene, gradients, layers, runs, blurId, restInput, EXPRESSIONS, mixFace, lightPalette, SPRINGS } = globalThis.PersonaCore
const HZ = 240, BLINK = [0.08, 0.14]

// The app draws her head's outline from 20 rings, which is plenty at its size. On a cinema screen the straight bits show,
// so here is the same head (the numbers are persona-core's) from many more points.
const RINGS = 120, ROUND = 144, ball = []
for (let i = 0; i <= RINGS; i++) {
  const t = -Math.cos((i / RINGS) * Math.PI), n = Math.sqrt(Math.max(0, t >= 0 ? 1 - t * t : 1 - (-t) ** 1.8))
  for (let k = 0; k < ROUND; k++) { const a = (k / ROUND) * Math.PI * 2; ball.push(159 * n * Math.sin(a), -(t >= 0 ? 165 : 290) * t - 110, 150 * n * Math.cos(a) + (t < 0 ? 50 * (-t) ** 1.5 : 0)) }
}
function outline({ hx, hy, bx, by, breath, phase, face }) {
  const g = phase * Math.PI * 2, f = face.pulse * (0.62 * Math.sin(g) + 0.38 * Math.sin(g * 1.73 + 1))
  const yaw = hx * 0.52, pitch = (hy < 0 ? -hy * 0.36 : -hy * 0.28) + face.nod + f * 0.025, roll = face.tilt - hx * 0.15
  const jx = 440 + bx * 9.6 + hx * 40, jy = 310 + by * 8 + hy * 18 - breath * 3
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), pts = []
  for (let i = 0; i < ball.length; i += 3) {
    const r = ball[i], s = ball[i + 1], a = ball[i + 2], x = r * cy + a * sy, c = a * cy - r * sy, l = s * cp - c * sp, y = s * sp + c * cp, k = 1500 / (1500 - y)
    pts.push([jx + (x * cr - l * sr) * k, jy + (x * sr + l * cr) * k])
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const side = list => { const h = []; for (const p of list) { while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop() } h.push(p) } h.pop(); return h }
  const hull = [...side(pts), ...side(pts.reverse())]
  // Even steps along it, then a curve through the middles.
  const long = [0]
  hull.forEach((p, i) => { const q = hull[(i + 1) % hull.length]; long.push(long[i] + Math.hypot(q[0] - p[0], q[1] - p[1])) })
  const N = 96, even = [], total = long[hull.length]
  for (let i = 0, k = 0; i < N; i++) { const d = (i / N) * total; while (long[k + 1] < d) k++; const p = hull[k], q = hull[(k + 1) % hull.length], m = (d - long[k]) / (long[k + 1] - long[k] || 1); even.push([p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m]) }
  const mid = i => { const a = even[i % N], b = even[(i + 1) % N]; return `${((a[0] + b[0]) / 2).toFixed(2)} ${((a[1] + b[1]) / 2).toFixed(2)}` }
  return `M${mid(N - 1)}${even.map((p, i) => `Q${p[0].toFixed(2)} ${p[1].toFixed(2)} ${mid(i)}`).join('')}Z`
}

/**
 * `moods`: [[time, name], ...]; `looks`: [[time, x, y], ...]; `blinks`: [time, ...]; `pushes`: [[time, x, y], ...], a knock to the head.
 * `bare`: her head alone, for when she is the sun.
 * The springs run once through the whole film and are written down.
 */
export function createPersona(into, { moods, looks, blinks, pushes, lids = [[0, 0]], bare = false }) {
  const grads = gradients(lightPalette).map(g => {
    const stops = g.stops.map(s => `<stop offset="${s.offset}" stop-color="${s.color}" stop-opacity="${s.opacity ?? 1}"/>`).join('')
    return g.kind === 'radial'
      ? `<radialGradient id="pg-${g.id}" cx="${g.cx}" cy="${g.cy}" r="${g.r}">${stops}</radialGradient>`
      : `<linearGradient id="pg-${g.id}" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"${g.user ? ' gradientUnits="userSpaceOnUse"' : ''}>${stops}</linearGradient>`
  }).join('')
  const groups = runs(layers(lightPalette).filter(l => l.key !== 'fade'))
  const blurs = [...new Set(groups.map(r => r.blur).filter(Boolean))].map(b => `<filter id="pg-${blurId(b)}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${b}"/></filter>`).join('')
  const body = groups.map(r => {
    const ps = r.layers.map(l => `<path data-path="${l.path}"${l.glow ? ` data-glow="${l.opacity}"` : ''} fill="${l.gradient ? `url(#pg-${l.gradient})` : l.fill}"${l.strokeGradient || l.stroke ? ` stroke="${l.strokeGradient ? `url(#pg-${l.strokeGradient})` : l.stroke}"` : ''}${l.strokeWidth ? ` stroke-width="${l.strokeWidth}"` : ''} stroke-linecap="round" stroke-linejoin="round" opacity="${l.opacity ?? 1}"/>`).join('')
    return r.blur ? `<g filter="url(#pg-${blurId(r.blur)})">${ps}</g>` : ps
  }).join('')
  const box = document.createElement('div')
  Object.assign(box.style, { position: 'absolute', left: 0, top: 0, width: 0, height: 0 })
  // 1000 units wide, with the middle of the head (440, 310) at the box's own corner.
  box.innerHTML = `<svg viewBox="-60 -190 1000 1290" width="1000" height="1290" style="position:absolute;left:-500px;top:-500px;overflow:visible"><defs>${grads}${blurs}</defs>${body}</svg>`
  into.append(box)
  const nodes = [...box.querySelectorAll('[data-path]')], svg = box.firstChild

  const kept = []
  const at = (list, t) => { let v = list[0]; for (const x of list) if (x[0] <= t) v = x; return v }
  const lag = { eyes: [0, 0, 0, 0], head: [0, 0, 0, 0], body: [0, 0, 0, 0] }
  let from = EXPRESSIONS[moods[0][1]], to = from, mix = 1, speed = 0, phase = 0, mood = moods[0]
  const knocks = [...pushes]
  for (let i = 0; i <= LENGTH * HZ; i++) {
    const t = i / HZ, h = 1 / HZ
    const m = at(moods, t)
    if (m !== mood) { from = mixFace(from, to, mix); to = EXPRESSIONS[m[1]]; mix = 0; speed = 0; mood = m }
    speed += (SPRINGS.face.stiffness * (1 - mix) - SPRINGS.face.damping * speed) * h
    mix += speed * h
    const [, tx, ty] = at(looks, t)
    if (knocks[0] && t >= knocks[0][0]) { const [, x, y] = knocks.shift(); lag.head[2] += x; lag.head[3] += y; lag.body[3] += y * 0.8 }
    for (const k in lag) {
      const l = lag[k], s = SPRINGS[k]
      l[2] += (s.stiffness * (tx - l[0]) - s.damping * l[2]) * h
      l[3] += (s.stiffness * (ty - l[1]) - s.damping * l[3]) * h
      l[0] += l[2] * h
      l[1] += l[3] * h
    }
    const face = mixFace(from, to, mix)
    phase += h * face.rate
    let shut = 0
    for (const b of blinks) { const d = t - b; if (d > 0 && d < BLINK[0] + BLINK[1]) shut = d < BLINK[0] ? d / BLINK[0] : 1 - (d - BLINK[0]) / BLINK[1] }
    // `lids`: how far shut her eyes are held, [[time, 0-1], ...], from one to the next.
    { let k = 0; while (k < lids.length - 1 && lids[k + 1][0] <= t) k++; const a = lids[k], b = lids[k + 1] ?? a; shut = Math.max(shut, a[1] + (b[1] - a[1]) * clamp((t - a[0]) / (b[0] - a[0] || 1))) }
    if (i % 2 === 0) kept.push({ ...restInput(), ex: lag.eyes[0], ey: lag.eyes[1], hx: lag.head[0], hy: lag.head[1], bx: lag.body[0], by: lag.body[1], blinkL: shut, blinkR: shut, face, phase, breath: -Math.cos((t / 3) * Math.PI) })
  }

  let isWinking = 0
  return {
    box,
    wink(x) { isWinking = x },
    /** The middle of the head goes to x, y. `scale` 1 makes the head about 455 pixels tall. */
    draw(t, x, y, scale = 1, turn = 0) {
      const now = kept[clamp(Math.round(t * HZ / 2), 0, kept.length - 1)], scene = computeScene({ ...now, ...(isWinking ? { blinkR: isWinking } : {}) })
      scene.head = outline(now)
      for (const n of nodes) {
        n.setAttribute('d', bare && /body|edge|fade/.test(n.dataset.path) ? '' : scene[n.dataset.path])
        if (n.dataset.glow) n.setAttribute('opacity', Math.min(1, (n.dataset.glow * scene.glow) / 0.75))
      }
      // Sized rather than scaled, so the blurs and edges are drawn at full sharpness.
      svg.setAttribute('width', 1000 * scale)
      svg.setAttribute('height', 1290 * scale)
      svg.style.left = svg.style.top = `${-500 * scale}px`
      box.style.transform = `translate(${x}px,${y}px) rotate(${turn}deg)`
    },
  }
}
