import type { Show } from '../live/show.ts'
import { colour } from '../live/worlds.ts'
import type { Phone } from '../phone/phone.ts'
import type { Change } from '../phone/screens.ts'
import { reducesMotion } from '../phone/spring.ts'
import { Persona } from '../persona/persona.ts'
import { basil } from '../toys/basil.ts'
import { plates } from '../toys/plates.ts'
import { runs } from '../toys/runs.ts'
import { stars } from '../toys/stars.ts'
import { strings } from '../toys/strings.ts'
import { askBar, headline } from './ask.ts'
import { join } from './join.ts'
import { notice } from './notice.ts'

const one = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!
let show: Show | null = null

const [askHer, joinHer] = [...document.querySelectorAll<HTMLElement>('.seat .her')].map(el => new Persona(el, { aura: false })) as [Persona, Persona]
window.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') for (const her of [askHer, joinHer]) her.lookAt(e.clientX, e.clientY) }, { passive: true })
document.documentElement.addEventListener('pointerleave', () => { askHer.rest(); joinHer.rest() })

notice(one('.giant'))

/** What is done on the page is done in the app on the phone beside it. */
const done = new Map<string, Change>()
const does = (id: string) => (change: Change) => {
  done.set(id, change)
  if (show?.here.id === id) show.phone()?.set(change)
}
const toys = new Map([['guitar', strings(one('.strings'))], ['run', runs(one('.runs'), does('run'))], ['spanish', plates(one('.plates'), does('spanish'))], ['basil', basil(one('.basil'), does('basil'))]])
// Until the live phone is here, and if it never comes, they can be played with all the same.
const early = new IntersectionObserver(entries => { for (const e of entries) toys.get(e.target.id)?.(e.isIntersecting) }, { threshold: 0.3 })
for (const id of toys.keys()) early.observe(one(`#${id}`))

const sky = stars(one('.stars')), change = one('#change'), hero = one('#top'), told = one('[data-told]')
const say = headline([...document.querySelectorAll<HTMLElement>('.line')])
const take = askBar(one<HTMLFormElement>('.ask'), askHer, () => show)

/** The song is there, or it isn't: the words, the sky and the button that has the keyboard. */
function sing(isThere: boolean) {
  sky(isThere && (!show || show.here === change))
  if (change.classList.contains('is-changed') === isThere) return
  const had = document.activeElement?.matches('#change .act') ?? false
  change.classList.toggle('is-changed', isThere)
  // The new words come out from under the colour as it goes by.
  if (show?.here === change && show.wave) for (const el of change.querySelectorAll<HTMLElement>('h2, .ask-again')) {
    const { left, top } = el.getBoundingClientRect()
    show.wave.open(el, left, top)
  }
  if (had) change.querySelector<HTMLElement>(isThere ? '.act.then' : '.act.there')!.focus({ preventScroll: true })
  told.textContent = isThere ? 'The song was added.' : 'The song was removed.'
}
for (const b of document.querySelectorAll<HTMLElement>('[data-tell]')) b.addEventListener('click', () => {
  const id = b.dataset['tell']!, isThere = id === 'twinkle', world = isThere ? 'night' : 'strum', phone = show?.phone()
  // Asked for beside the phone, and done on it.
  if (phone) isThere ? phone.ask(id, false) : phone.without('twinkle', false)
  else if (show) show.become(change, world, true)
  else {
    sing(isThere)
    // Where the live phone will start from.
    change.dataset['world'] = world
    colour(change, world)
    change.querySelector('img')!.src = `/screens/${world}.webp`
  }
})
for (const b of document.querySelectorAll<HTMLElement>('[data-use]')) b.addEventListener('click', () => show?.use(b))

async function begin() {
  const [{ Show }, stand] = await Promise.all([import('../live/show.ts'), makeStand()])
  await stand.warm(['start'])
  early.disconnect()
  show = new Show(one('.stage'), stand, async () => (await import('../phone/phone.ts')).Phone)
  show.onUsed = take
  const heard = new WeakSet<Phone>()
  let last: Phone | null = null
  show.on((stop, world) => {
    if (stop === hero) say(world, show?.wave ?? null)
    for (const [id, onHere] of toys) onHere(stop.id === id)
    sing(world === 'night' || (stop !== change && change.classList.contains('is-changed')))
    const phone = show?.phone() ?? null
    if (phone && phone !== last && done.has(stop.id)) phone.set(done.get(stop.id)!)
    last = phone
    if (stop !== change || !phone || heard.has(phone)) return
    heard.add(phone)
    // Whoever asks on the phone itself turns the page too.
    phone.on('change', what => { if (show?.here === change && what !== 'pose') show.become(change, phone.has('twinkle') ? 'night' : 'strum', true) })
  })
  join(one<HTMLFormElement>('form[data-waitlist]'), joinHer, () => {
    if (reducesMotion()) return
    stand.letGo(1500)
    stand.scatter('start')
  })
  await stand.warm(['guitar', 'run', 'spanish', 'plants', 'strum', 'night'])
  for (const app of ['guitar', 'run', 'spanish', 'plants'] as const) await show.ready(app)
}

async function makeStand() {
  const isCalm = reducesMotion()
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('Nothing to draw with')
    const { Scene } = await import('../live/scene.ts')
    return new Scene(isCalm)
  } catch {
    // No drawing in depth here.
    const { Flat } = await import('../live/flat.ts')
    return new Flat()
  }
}
// Without it the page is still all there, with pictures of the phone.
begin().catch(() => {})

for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href="#early"]')) a.addEventListener('click', () => setTimeout(() => one<HTMLInputElement>('#email').focus({ preventScroll: true }), 60))

/** The name is as wide as the page whatever its shape: the letters are set wider or narrower until it is. */
const name = one('.huge')
function fit() {
  const wide = (stretch: number) => {
    name.style.fontStretch = `${stretch}%`
    return [...name.children].reduce((w, el) => w + el.getBoundingClientRect().width + parseFloat(getComputedStyle(el).marginLeft) + parseFloat(getComputedStyle(el).marginRight), parseFloat(getComputedStyle(name).paddingRight))
  }
  const least = wide(62), most = wide(125)
  // The letters that stand in until the font is here have one width only.
  name.style.fontStretch = most - least < 1 ? '' : `${Math.max(62, Math.min(125, 62 + (63 * (name.clientWidth - least)) / (most - least)))}%`
}
new ResizeObserver(() => requestAnimationFrame(fit)).observe(name)
void document.fonts.load('900 1em Archivo').then(fit)
