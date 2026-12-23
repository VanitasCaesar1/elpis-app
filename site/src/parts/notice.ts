// The app's tab bar, very large, with her in her place beside it. Open one tab the most and she offers to put it first, as she does in the app.
import APPS from '../phone/apps.json'
import { isOn } from '../phone/isOn.ts'
import { TabBar } from '../phone/tabbar.ts'
import { Persona } from '../persona/persona.ts'

/** Opened this often, and more than any other, a tab is worth moving. */
const OFTEN = 3
/** The bar and her seat beside it, as the app has them on a phone. */
const WIDE = 362
const app = APPS.guitar

export function notice(host: HTMLElement) {
  host.innerHTML = `<div class="giant-in"><div class="giant-bar"></div><div class="giant-seat"></div><div class="giant-face"><div class="giant-her"></div></div></div>
<div class="nudge" role="status"><p></p><button type="button"></button></div>`
  // As wide as the page lets it be.
  const fill = () => host.style.setProperty('--s', String(host.clientWidth / WIDE))
  new ResizeObserver(() => requestAnimationFrame(fill)).observe(host)
  fill()
  const nudge = host.querySelector<HTMLElement>('.nudge')!, line = nudge.querySelector('p')!, button = nudge.querySelector('button')!
  const her = new Persona(host.querySelector<HTMLElement>('.giant-her')!, { aura: false })
  const start = [...app.order], seen = new Map(start.map(id => [id, 0]))
  const nameOf = (id: string) => app.tabs.find(t => t.id === id)!.name
  let order = [...start], act = () => {}, timer = 0, since = 0

  const bar = new TabBar(host.querySelector<HTMLElement>('.giant-bar')!, {
    tabs: start.map(id => app.tabs.find(t => t.id === id)!),
    at: start[0]!,
    onOpen: opened,
  })

  function say(words: string, action: string, then: () => void) {
    line.textContent = words
    button.textContent = action
    act = then
    since = performance.now()
    nudge.classList.add('is-on')
  }
  function hush() {
    nudge.classList.remove('is-on')
    clearTimeout(timer)
  }

  /** Goes by itself, but never from under someone who is on it. */
  function leave(ms: number) { timer = window.setTimeout(() => (isOn(nudge) ? leave(2000) : hush()), ms) }

  function opened(id: string) {
    const n = seen.get(id)! + 1
    seen.set(id, n)
    her.mood = n >= OFTEN - 1 ? 'curious' : 'neutral'
    const isMost = [...seen].every(([other, m]) => other === id || m < n)
    if (n < OFTEN || !isMost || order[0] === id) return
    clearTimeout(timer)
    her.mood = 'notify'
    say(`You open ${nameOf(id)} the most. Put it first?`, 'Put it first', () => first(id))
  }

  function first(id: string) {
    const was = order
    order = [id, ...order.filter(x => x !== id)]
    bar.order(order)
    her.mood = 'happy'
    say(`${nameOf(id)} is first now.`, 'Undo', () => {
      order = was
      bar.order(order)
      her.mood = 'neutral'
      hush()
    })
    for (const other of seen.keys()) seen.set(other, 0)
    leave(8000)
  }

  // The second half of a double click isn't for what has come in its place.
  button.addEventListener('click', () => { if (performance.now() - since > 450) act() })
  let rest = 0
  host.closest('section')!.addEventListener('pointermove', e => {
    her.lookAt(e.clientX, e.clientY)
    clearTimeout(rest)
    rest = window.setTimeout(() => her.rest(), 2400)
  }, { passive: true })
}
