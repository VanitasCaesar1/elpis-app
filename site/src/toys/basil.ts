// A basil that has gone too long without water. Hold the can over it: it drinks, and every leaf comes up.
import type { Change } from '../phone/screens.ts'
import { clamp, reducesMotion } from '../phone/spring.ts'

const LEAF = 'M0 0C-48-12-58-72 0-104C58-72 48-12 0 0Z', VEIN = 'M0-6L0-86'
/** Up its stem from the pot: where each leaf starts, which way it points when it is well, its size and its green. */
const LEAVES: [x: number, y: number, a: number, s: number, green: string][] = [
  [-34, -96, -104, 1.18, '#3F8F3B'], [40, -84, 102, 1.2, '#3F8F3B'], [-14, -60, -124, 0.98, '#2F7A34'], [22, -52, 126, 0.96, '#2F7A34'],
  [-40, -176, -74, 1.36, '#58AE45'], [42, -168, 76, 1.38, '#58AE45'], [-10, -150, -38, 1.12, '#4A9F40'], [16, -146, 36, 1.1, '#4A9F40'],
  [-30, -262, -58, 1.24, '#79C64F'], [34, -256, 60, 1.22, '#79C64F'], [-6, -286, -22, 1.02, '#97D65C'], [10, -288, 24, 1, '#A8DF68'], [2, -306, 0, 0.78, '#C2EC84'],
]
const STEMS = ['M-18 10C-26-60-44-120-40-178', 'M18 10C26-60 46-120 42-170', 'M0 10C-4-110-2-210 2-306', 'M-6 10C-12-120-24-200-30-264', 'M8 10C14-120 28-190 34-258']
/** From full to thirsty, and from thirsty to full, in seconds. */
const DRIES = 26, DRINKS = 1.7

/** `does` hears when it has had its water, as the app keeps it. Watered today, it stays so there. */
export function basil(host: HTMLElement, does: (change: Change) => void) {
  host.innerHTML = `<svg viewBox="-260 -470 520 760" aria-hidden="true">
<g class="plant"><g class="stems" fill="none" stroke="#5DA542" stroke-width="11" stroke-linecap="round">${STEMS.map(d => `<path d="${d}"/>`).join('')}</g>
<g class="leaves">${LEAVES.map(([,,,, green]) => `<g><path d="${LEAF}" fill="${green}"/><path d="${VEIN}" fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="3" stroke-linecap="round"/></g>`).join('')}</g></g>
<path d="M-150 40L-122 290H122L150 40Z" fill="#C9602F"/><path d="M60 40L40 290H122L150 40Z" fill="#A84A22"/>
<path d="M-168-6C-168-20-160-26-148-26H148C160-26 168-20 168-6V30C168 42 160 48 148 48H-148C-160 48-168 42-168 30Z" fill="#DB7340"/><path d="M70 48L84-26H148C160-26 168-20 168-6V30C168 42 160 48 148 48Z" fill="#BF5B2C"/>
<ellipse class="soil" cx="0" cy="-22" rx="140" ry="15"/>
<g class="falls" fill="#BFE6FF"></g>
</svg>
<svg class="can" viewBox="0 0 220 170" aria-hidden="true"><path d="M112 34C112-4 196-4 196 60V100" fill="none" stroke="#D9486E" stroke-width="13"/><path d="M84 92L26 42" stroke="#FF6F9C" stroke-width="17" stroke-linecap="round"/><path d="M8 52L42 14" stroke="#FFB5CF" stroke-width="15" stroke-linecap="round"/><path d="M74 58H190L200 150C200 158 194 162 186 162H78C70 162 64 158 64 150Z" fill="#FF6F9C"/><path d="M150 58H190L200 150C200 158 194 162 186 162H150Z" fill="#E9527F"/><ellipse cx="132" cy="58" rx="58" ry="9" fill="#8E1E43"/></svg>
<button type="button" class="water">Water it</button>`
  const plant = host.querySelector<SVGGElement>('.plant')!, leaves = [...host.querySelectorAll<SVGGElement>('.leaves > g')], soil = host.querySelector<SVGElement>('.soil')!, falls = host.querySelector<SVGGElement>('.falls')!
  const can = host.querySelector<HTMLElement>('.can')!, button = host.querySelector<HTMLButtonElement>('.water')!, svg = host.querySelector('svg')!
  const swing = leaves.map(() => ({ a: 1, v: 0 })), drops: { el: SVGCircleElement, x: number, y: number, v: number }[] = []
  let wet = 0.08, isOn = false, isPouring = false, frame = 0, then = 0, drip = 0, mouth = { x: 0, y: -430 }, isDue = 0, n = 0

  function draw(now: number) {
    const dt = Math.min(0.04, (now - then) / 1000), isCalm = reducesMotion()
    then = now
    wet = clamp(wet + (isPouring ? dt / DRINKS : -dt / DRIES))
    if (isPouring && !isCalm && (drip -= dt) < 0) {
      drip = 0.012
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      el.setAttribute('r', String(3 + (n++ * 5) % 4))
      falls.append(el)
      drops.push({ el, x: mouth.x + ((n * 47) % 74) - 37, y: mouth.y + ((n * 23) % 19), v: 120 + ((n * 53) % 90) })
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]!
      d.v += 1500 * dt
      d.y += d.v * dt
      d.el.setAttribute('cx', String(d.x))
      d.el.setAttribute('cy', String(d.y))
      if (d.y > -24) { d.el.remove(); drops.splice(i, 1) }
    }
    const t = now / 1000, dry = 1 - wet
    LEAVES.forEach(([x, y, a, s], i) => {
      const w = swing[i]!, side = Math.sign(a) || (i % 2 ? 1 : -1), late = clamp(dry * 1.5 - (i % 5) * 0.08)
      // Dry, a leaf hangs from its stem; wet, it stands off it.
      if (isCalm) w.a = late
      else { w.v += (70 * (late - w.a) - 7.5 * w.v) * dt; w.a += w.v * dt }
      const turn = a + (side * 172 - a) * w.a * 0.8 + Math.sin(t * 1.3 + i) * 1.6 * (isCalm ? 0 : 1)
      leaves[i]!.setAttribute('transform', `translate(${x + side * dry * 6} ${y + dry * (Math.abs(y) * 0.2)}) rotate(${turn}) scale(${s * (1 - 0.26 * w.a)} ${s * (1 - 0.1 * w.a)})`)
    })
    plant.style.filter = `saturate(${1 - dry * 0.5}) sepia(${dry * 0.8})`
    plant.querySelector('.stems')!.setAttribute('transform', `scale(1 ${1 - dry * 0.2})`)
    soil.style.fill = wet > 0.5 ? '#3A1D12' : '#7A4A30'
    const isWell = wet > (host.classList.contains('is-well') ? 0.4 : 0.72)
    if (isWell !== host.classList.contains('is-well')) {
      host.classList.toggle('is-well', isWell)
      const lastWatered = new Date().toISOString()
      // The other pots are whoever added them's.
      if (isWell) does(({ pots }) => ({ pots: (pots as { id: string }[]).map(p => p.id === 'basil' ? { ...p, lastWatered } : p) }))
    }
    frame = isOn && (!isCalm || isPouring) ? requestAnimationFrame(draw) : 0
  }
  const go = () => { if (!frame) { then = performance.now(); frame = requestAnimationFrame(draw) } }
  const pour = (is: boolean) => { isPouring = is; host.classList.toggle('is-pouring', is); go() }

  function follow(e: PointerEvent) {
    const box = host.getBoundingClientRect()
    can.style.translate = `${e.clientX - box.left - 20}px ${e.clientY - box.top - 60}px`
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
    mouth = { x: clamp(at.x, -130, 130), y: Math.min(at.y, -60) }
  }
  host.addEventListener('pointermove', follow)
  host.addEventListener('pointerdown', e => { if (e.target !== button && !button.contains(e.target as Node)) { follow(e); pour(true) } })
  for (const end of ['pointerup', 'pointerleave', 'pointercancel']) host.addEventListener(end, () => { if (isPouring && !isDue) pour(false) })
  button.addEventListener('click', () => {
    host.classList.add('is-helped')
    mouth = { x: 0, y: -430 }
    pour(true)
    clearTimeout(isDue)
    isDue = window.setTimeout(() => { isDue = 0; pour(false); host.classList.remove('is-helped') }, 1900)
  })
  then = performance.now()
  draw(then)
  return (isHere: boolean) => { isOn = isHere; if (isHere) go() }
}
