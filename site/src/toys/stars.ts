// A night sky left open: every star draws an arc round one that doesn't move. Moving the pointer turns the sky faster.
import { reducesMotion } from '../phone/spring.ts'

const INKS = ['#FFD65C', '#F1F2FF', '#9BA8FF', '#5FE0C8', '#FFB5CF']
const STARS = Array.from({ length: 300 }, (_, i) => {
  const lot = (n: number) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x) }
  return { r: 0.03 + 0.97 * Math.sqrt(lot(1)), a: lot(2) * Math.PI * 2, long: 0.1 + lot(3) * 0.42, ink: INKS[Math.floor(lot(4) ** 1.6 * INKS.length)]!, wide: 0.8 + lot(5) ** 3 * 3.4 }
})

export function stars(host: HTMLElement) {
  const el = document.createElement('canvas'), c = el.getContext('2d')!, words = [...host.closest('section')!.querySelectorAll<HTMLElement>('h2, .ask-again')]
  host.append(el)
  let w = 0, h = 0, frame = 0, isOn = false, then = 0, a = 0, open = 0, quick = 1
  function resize() {
    const k = Math.min(devicePixelRatio, 2)
    w = host.clientWidth
    h = host.clientHeight
    el.width = w * k
    el.height = h * k
    c.setTransform(k, 0, 0, k, 0, 0)
    paint()
  }
  function paint() {
    c.clearRect(0, 0, w, h)
    const cx = w / 2, cy = h * (w > h ? 0.5 : 0.7), far = Math.hypot(w, h) * 0.86
    c.lineCap = 'round'
    for (const s of STARS) {
      const to = s.a + a, r = s.r * far, y = cy + Math.sin(to) * r, x = cx + Math.cos(to) * r
      if (x < -300 || y < -300 || x > w + 300 || y > h + 300) continue
      c.beginPath()
      c.arc(cx, cy, r, to - s.long * open, to)
      c.strokeStyle = s.ink
      c.globalAlpha = 0.62
      c.lineWidth = s.wide
      c.stroke()
      c.beginPath()
      c.arc(x, y, s.wide * 1.1, 0, 7)
      c.fillStyle = '#fff'
      c.globalAlpha = 1
      c.fill()
    }
    // Faint behind what there is to read.
    const box = host.getBoundingClientRect()
    c.globalAlpha = 1
    c.globalCompositeOperation = 'destination-out'
    for (const el of words) {
      const b = el.getBoundingClientRect()
      if (!b.width) continue
      c.save()
      c.translate(b.left - box.left + b.width / 2, b.top - box.top + b.height / 2)
      c.scale(b.width * 0.66, b.height * 0.8 + 20)
      const g = c.createRadialGradient(0, 0, 0.55, 0, 0, 1)
      g.addColorStop(0, '#000000d0')
      g.addColorStop(1, '#0000')
      c.fillStyle = g
      c.fillRect(-1, -1, 2, 2)
      c.restore()
    }
    c.globalCompositeOperation = 'source-over'
  }
  function draw(now: number) {
    const dt = Math.min(0.05, (now - then) / 1000)
    then = now
    open += (1 - open) * Math.min(1, dt * 0.9)
    quick += (1 - quick) * Math.min(1, dt * 1.4)
    a += dt * 0.035 * quick
    paint()
    frame = isOn ? requestAnimationFrame(draw) : 0
  }
  host.closest('section')!.addEventListener('pointermove', e => { quick = Math.min(16, quick + Math.hypot(e.movementX, e.movementY) * 0.045) })
  new ResizeObserver(() => requestAnimationFrame(resize)).observe(host)
  return (isHere: boolean) => {
    if (isHere === isOn) return
    isOn = isHere
    if (!isHere) return
    if (reducesMotion()) { open = 1; paint(); return }
    open = 0
    quick = 14
    then = performance.now()
    if (!frame) frame = requestAnimationFrame(draw)
  }
}
