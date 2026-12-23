import { Stage } from '../stage/stage.ts'
import { askBar } from './ask.ts'
import { join } from './join.ts'
import { notice } from './notice.ts'

const el = document.querySelector<HTMLElement>('.stage')!, over = document.querySelector<HTMLElement>('.over')!, root = document.documentElement

// The header makes way for the film, and comes back for whoever turns round, where there is room for it.
let was = scrollY
window.addEventListener('scroll', () => {
  const y = scrollY
  if (Math.abs(y - was) < 8) return
  const { top, bottom } = over.getBoundingClientRect(), isOver = top < 60 && bottom > 0
  const isDown = y > innerHeight * 0.4
  root.classList.toggle('is-away', isDown && (y > was || isOver || root.classList.contains('is-tall')))
  root.classList.toggle('is-down', isDown)
  was = y
}, { passive: true })

notice(document.querySelector<HTMLElement>('.giant')!)

const stage = new Stage(el, { land: el.dataset['land']!, port: el.dataset['port']! })
askBar(document.querySelector<HTMLFormElement>('.ask')!, stage)
join(document.querySelector<HTMLFormElement>('form[data-waitlist]')!, stage)

// The film types it into the phone and sends it.
for (const b of document.querySelectorAll<HTMLElement>('[data-ride]')) {
  const loop = b.dataset['ride']!
  b.addEventListener('click', async e => { if (await stage.go(loop) && !e.detail) void stage.toPhone(loop) })
}
// Read about beside the phone, and done on it.
for (const b of document.querySelectorAll<HTMLElement>('[data-tell]')) {
  b.addEventListener('click', () => stage.tell(b.dataset[b.closest('[data-undone]') ? 'again' : 'tell']!))
}
for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href="#early"]')) {
  a.addEventListener('click', e => {
    e.preventDefault()
    void stage.go('clouds', 96).then(isThere => { if (isThere) document.querySelector<HTMLInputElement>('#email')!.focus({ preventScroll: true }) })
  })
}
for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href="#top"]')) {
  a.addEventListener('click', e => {
    e.preventDefault()
    scrollTo({ top: 0, behavior: 'instant' })
  })
}
