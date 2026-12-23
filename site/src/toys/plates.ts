import type { Change } from '../phone/screens.ts'

// The Spanish app's 25 plates, all on one wall. Each turns over to its English.
const WALL: [string, string][] = [
  ['Mucho gusto', 'Nice to meet you'], ['Gracias por recibirme', 'Thank you for having me'], ['¿Se puede?', 'May I come in?'], ['¿Cómo está usted?', 'How are you?'], ['Qué bonita su casa', 'What a lovely home you have'],
  ['Buenos días', 'Good morning'], ['Con permiso', 'Excuse me, may I get by?'], ['¿Dónde está el baño?', 'Where is the bathroom?'], ['Provecho', 'Enjoy your meal'], ['Buenas noches', 'Good night'],
  ['¿Le ayudo?', 'Can I help you?'], ['¿Dónde pongo esto?', 'Where do I put this?'], ['¿Pongo la mesa?', 'Shall I set the table?'], ['¿Lavo los trastes?', 'Shall I wash the dishes?'], ['¿Necesita algo?', 'Do you need anything?'],
  ['No entiendo', 'I don’t understand'], ['Más despacio, por favor', 'Slower, please'], ['¿Cómo se dice...?', 'How do you say...?'], ['¿Puede repetirlo?', 'Could you say that again?'], ['Estoy aprendiendo', 'I’m learning'],
  ['Ya me voy', 'I’m heading out now'], ['Gracias por todo', 'Thank you for everything'], ['Todo estuvo muy rico', 'Everything was delicious'], ['Que descanse', 'Rest well'], ['Hasta luego', 'See you later'],
]
/** Face and rim. */
const GLAZE = [['#FFB5CF', '#FFFFFF'], ['#FFFFFF', '#FF8F61'], ['#62D2CA', '#FFFFFF'], ['#FF8F61', '#FFFFFF'], ['#FFFFFF', '#62D2CA'], ['#FFE07A', '#FFFFFF'], ['#FFFFFF', '#FFB5CF']]

/** Between one plate and the next, as a part of their width. */
const GAP = 0.06
interface Room { x: number, y: number, w: number, h: number }
/** How many fit in a room, in rows that lie in each other's gaps, and where. */
function rows({ x, y, w, h }: Room, d: number) {
  const step = d * (1 + GAP), down = step * 0.885, many = Math.floor((h - d) / down) + 1, spots: [number, number][] = []
  if (w < d || h < d) return spots
  for (let r = 0; r < many; r++) {
    const isIn = r % 2 === 1, n = Math.floor((w - (isIn ? step / 2 : 0) + step - d) / step)
    for (let k = 0; k < n; k++) spots.push([x + (isIn ? step / 2 : 0) + k * step, y + h - d - (many - 1 - r) * down])
  }
  return spots
}

/** `does` hears which one was turned last, as the app keeps it. */
export function plates(host: HTMLElement, does: (change: Change) => void) {
  const all = WALL.map(([es, en], i) => {
    const b = document.createElement('button'), [face, rim] = GLAZE[(i * 3 + Math.floor(i / 7)) % GLAZE.length]!
    b.type = 'button'
    b.className = 'plate'
    b.tabIndex = i ? -1 : 0
    b.style.cssText = `--face:${face};--rim:${rim};--i:${i};--lean:${((i * 47) % 13) - 6}deg`
    b.innerHTML = `<span class="turn"><span class="side" lang="es">${es}</span><span class="side english" lang="en" aria-hidden="true">${en}</span></span>`
    b.setAttribute('aria-pressed', 'false')
    b.addEventListener('click', () => {
      const isOver = b.classList.toggle('is-over'), [front, back] = b.querySelectorAll('.side')
      b.setAttribute('aria-pressed', String(isOver))
      front!.toggleAttribute('aria-hidden', false)
      back!.toggleAttribute('aria-hidden', false);
      (isOver ? front! : back!).setAttribute('aria-hidden', 'true')
      does({ sayIndex: i })
    })
    host.append(b)
    return b
  })
  // One stop for the keyboard, and the arrows from there.
  host.addEventListener('focusin', e => { for (const b of all) b.tabIndex = b === e.target ? 0 : -1 })
  host.addEventListener('keydown', e => {
    const at = all.indexOf(e.target as HTMLButtonElement), to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key]
    if (at < 0 || to === undefined) return
    e.preventDefault()
    all[(to + all.length) % all.length]!.focus()
  })

  /** On a wide window the table is laid round the phone: as large as all 25 will go on either side of it. */
  const pin = host.closest('.pin')!, words = pin.querySelector<HTMLElement>('.words')!, slot = pin.querySelector<HTMLElement>('.slot')!, isTall = matchMedia('(max-aspect-ratio: 17/20), (max-width: 40rem)')
  function lay() {
    host.classList.toggle('is-laid', !isTall.matches)
    if (isTall.matches) { host.style.removeProperty('--d'); return }
    const w = host.clientWidth, h = host.clientHeight, edge = parseFloat(getComputedStyle(words).paddingLeft), room = slot.offsetWidth * 0.5 + slot.offsetHeight * 0.085, top = words.offsetTop + words.offsetHeight + 16
    const left: Room = { x: edge - 8, y: top, w: w / 2 - room - edge + 8, h: h - top - 14 }, right: Room = { x: w / 2 + room, y: 18, w: w / 2 - room - edge * 0.4, h: h - 32 }
    let d = 190
    while (d > 40 && rows(left, d).length + rows(right, d).length < all.length) d -= 2
    const far = rows(right, d), near = rows(left, d), n = Math.min(far.length, Math.max(all.length - near.length, Math.round((all.length * far.length) / (far.length + near.length))))
    host.style.setProperty('--d', `${d}px`)
    // Where there is room to spare, the places nearest the top stay empty.
    ;[...near.slice(near.length - all.length + n), ...far.slice(far.length - n)].forEach(([x, y], i) => all[i]!.style.translate = `${x}px ${y}px`)
  }
  new ResizeObserver(() => requestAnimationFrame(lay)).observe(host)
  isTall.addEventListener('change', lay)
  void document.fonts.ready.then(lay)
  return () => {}
}
