// Six strings from the top of the page to the bottom. The pointer crossing one plucks it; pressing plays it.
import { clamp, reducesMotion } from '../phone/spring.ts'
import { pluck, wake } from './sound.ts'

/** Low E to high E: how thick, and the note. */
const STRINGS = [[9.5, 82.41], [8, 110], [6.6, 146.83], [5, 196], [3.6, 246.94], [2.8, 329.63]] as const
const FRETS = [0.085, 0.3, 0.505, 0.7, 0.885]

interface Swing { size: number, at: number, since: number }

export function strings(host: HTMLElement) {
  const el = document.createElement('canvas'), c = el.getContext('2d')!
  host.append(el)
  const swings: Swing[] = STRINGS.map(() => ({ size: 0, at: 0.5, since: 0 }))
  let w = 0, h = 0, frame = 0, isOn = false, last: { x: number, y: number } | null = null, wound: CanvasPattern | null = null

  const xOf = (i: number) => w * (0.09 + i * 0.164)

  function resize() {
    const k = Math.min(devicePixelRatio, 2)
    w = host.clientWidth
    h = host.clientHeight
    el.width = w * k
    el.height = h * k
    c.setTransform(k, 0, 0, k, 0, 0)
    // One turn of the winding, tiled.
    const turn = document.createElement('canvas'), t = turn.getContext('2d')!
    turn.width = 1
    turn.height = 4
    for (const [y, ink] of ['#F6D79B', '#D09B52', '#7E5226', '#B07C3E'].entries()) { t.fillStyle = ink; t.fillRect(0, y, 1, 1) }
    wound = c.createPattern(turn, 'repeat')
    draw(performance.now())
  }

  function hit(i: number, y: number, hard: number, isLoud: boolean, now: number) {
    swings[i] = { size: clamp(hard, 5, w * 0.05), at: clamp(y / h, 0.12, 0.88), since: now }
    if (isLoud) pluck(STRINGS[i]![1], hard / 30)
    frame ||= requestAnimationFrame(draw)
  }

  /** Where a string is, `s` of the way down. */
  const bend = (swing: Swing, i: number, s: number, now: number) => {
    const t = (now - swing.since) / 1000, a = swing.size * Math.exp(-t * (1.5 + i * 0.22))
    const tent = s < swing.at ? s / swing.at : (1 - s) / (1 - swing.at), first = Math.sin(Math.PI * s)
    // Pulled to a point at first, then it rounds out.
    const shape = first + (tent - first) * Math.exp(-t * 9)
    return a * shape * Math.cos(t * (58 + i * 9))
  }

  function draw(now: number) {
    frame = 0
    c.clearRect(0, 0, w, h)
    for (const f of FRETS) {
      const y = f * h
      c.fillStyle = '#0000003d'
      c.fillRect(0, y + 4, w, 5)
      const g = c.createLinearGradient(0, y - 4, 0, y + 5)
      g.addColorStop(0, '#FFF4E4')
      g.addColorStop(0.45, '#D9B892')
      g.addColorStop(1, '#6E4530')
      c.fillStyle = g
      c.fillRect(0, y - 4, w, 9)
    }
    let isMoving = false
    STRINGS.forEach(([thick, _], i) => {
      const x = xOf(i), swing = swings[i]!, size = swing.size * Math.exp(-((now - swing.since) / 1000) * (1.5 + i * 0.22)), isSwinging = size > 0.25
      if (isSwinging) isMoving = true
      c.lineCap = 'butt'
      const line = (dx: number, of: number) => {
        c.beginPath()
        for (let k = 0; k <= 40; k++) { const s = k / 40; c.lineTo(x + dx + (isSwinging ? bend(swing, i, s, now) * of : 0), s * h) }
      }
      c.lineWidth = thick
      c.strokeStyle = '#00000055'
      line(7, 1)
      c.stroke()
      // Quicker than the eye: where it has been is still there.
      if (isSwinging) for (const of of [-0.8, -0.35, 0.45]) {
        c.globalAlpha = 0.2
        c.strokeStyle = '#5FE0C8'
        line(0, of)
        c.stroke()
      }
      c.globalAlpha = 1
      line(0, 1)
      c.strokeStyle = i < 4 && wound ? wound : '#F4F1EA'
      c.stroke()
      c.lineWidth = thick * 0.3
      c.strokeStyle = '#ffffff80'
      line(-thick * 0.2, 1)
      c.stroke()
    })
    if (isMoving && isOn) frame ||= requestAnimationFrame(draw)
  }

  host.closest('section')!.addEventListener('pointermove', e => {
    const box = el.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, was = last
    last = { x, y }
    // Not while it is the phone that is being turned.
    if (!was || !isOn || y < 0 || y > h || document.documentElement.classList.contains('is-turning')) return
    STRINGS.forEach((_, i) => { if ((was.x - xOf(i)) * (x - xOf(i)) < 0) hit(i, y, 8 + Math.abs(x - was.x) * 0.9, e.buttons > 0, e.timeStamp) })
  })
  host.closest('section')!.addEventListener('pointerleave', () => { last = null })
  el.addEventListener('pointerdown', e => {
    const box = el.getBoundingClientRect(), x = e.clientX - box.left
    last = { x, y: e.clientY - box.top }
    const near = STRINGS.map((_, i) => Math.abs(xOf(i) - x)), i = near.indexOf(Math.min(...near))
    if (near[i]! < w * 0.07) hit(i, last.y, 26, true, e.timeStamp)
  })
  el.addEventListener('pointerup', wake)
  new ResizeObserver(() => requestAnimationFrame(resize)).observe(host)

  return (isHere: boolean) => {
    const isNew = isHere && !isOn
    isOn = isHere
    // One slow strum as you arrive.
    if (isNew && !reducesMotion()) STRINGS.forEach((_, i) => setTimeout(() => { if (isOn) hit(i, h * (0.42 + i * 0.03), 30 - i * 2, false, performance.now()) }, 520 + i * 85))
  }
}
