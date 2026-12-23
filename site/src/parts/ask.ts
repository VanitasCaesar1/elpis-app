// The first thing on the page: the app's own ask bar. Four things can be asked for here, and the page turns into each. Until someone does, it asks by itself.
import type { Show } from '../live/show.ts'
import type { Wave } from '../live/wave.ts'
import { WORLDS, type WorldId } from '../live/worlds.ts'
import { clamp, reducesMotion } from '../phone/spring.ts'
import type { Persona } from '../persona/persona.ts'

const READY: { go: WorldId, heard: RegExp }[] = [
  { go: 'guitar', heard: /guitar|\bchords?\b|\bstrum/ },
  // Running a shop or a book club is something else.
  { go: 'run', heard: /\b5 ?k\b|\bjog(ging)?\b|\brunners?\b|\bmarathon|\b(to run|running)\b(?! (a|an|my|our|the)\b)/ },
  { go: 'spanish', heard: /spanish|espa[nñ]ol/ },
  { go: 'plants', heard: /\bbasil\b|\bplants?\b(?!-)|\bherbs?\b|\bbalcony\b|\bgarden/ },
]
export const placeFor = (words: string) => READY.find(r => r.heard.test(words.toLowerCase()))
const SORRY = 'That one needs the app itself. On this page I can turn into the four below.'
/** Times round by itself, and how long each world stays. */
const ROUNDS = 2, STAYS = 4200

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

/** Her light runs along a bar with the words, as it does in the app, and fills it when they are sent. */
export const warm = (bar: HTMLElement, letters: number) => bar.style.setProperty('--warm', String(letters ? clamp(0.3 + letters * 0.021, 0, 0.88) : 0))
export const fill = (bar: HTMLElement) => bar.style.setProperty('--warm', '1.04')
export function lookAt(her: Persona, el: Element) {
  const box = el.getBoundingClientRect()
  her.lookAt(box.left + box.width / 2, box.top + box.height / 2)
}

/** The colour running out over the page takes the old headline with it and leaves the new one behind, its last two lines still spreading to fill the column. */
export function headline(lines: HTMLElement[]) {
  let now: WorldId = 'start'
  const going = new WeakSet<HTMLElement>()
  return (world: WorldId, wave: Wave | null) => {
    if (world === now) return
    const was = WORLDS[now].fg, { fg, turns } = WORLDS[world]
    now = world
    lines.forEach((line, i) => {
      const [words, wide] = i ? turns[i - 1]! : [line.firstElementChild!.textContent!, 101], old = [...line.children] as HTMLElement[], next = document.createElement('span')
      next.textContent = words
      next.style.fontStretch = `${wide}%`
      line.append(next)
      if (!wave) { for (const o of old) o.remove(); return }
      const { left, top, width, height } = line.getBoundingClientRect(), box = next.getBoundingClientRect()
      next.style.color = fg
      wave.open(next, box.left, box.top)
      // One already going is the last colour's to take.
      for (const o of old) if (!going.has(o)) {
        going.add(o)
        o.style.color ||= was
        wave.close(o, box.left, box.top, () => { o.remove(); if (!going.has(next)) next.style.color = '' })
      }
      if (i) next.animate({ fontStretch: ['62%', `${wide}%`] }, { duration: 620, delay: Math.max(0, wave.reaches(left + width * 0.4, top + height / 2) - 160), easing: 'cubic-bezier(.3, 1.4, .5, 1)', fill: 'backwards' })
    })
  }
}

/** Answers with what to call when someone starts using the page some other way. */
export function askBar(form: HTMLFormElement, her: Persona, show: () => Show | null) {
  const hero = form.closest<HTMLElement>('.stop')!, field = form.querySelector('input')!, ghost = form.querySelector<HTMLElement>('.ghost')!, send = form.querySelector('button')!
  const answer = hero.querySelector<HTMLElement>('.answer')!, ready = [...hero.querySelectorAll<HTMLButtonElement>('[data-ask]')]
  let turn = 0, sent = 0, isTaken = false, at = 0

  /** Types a line where the words will go, faint. False when something else began meanwhile. */
  async function type(text: string) {
    const mine = ++turn
    ghost.textContent = ''
    if (reducesMotion()) { ghost.textContent = text; return true }
    for (let n = 1; n <= text.length; n++) {
      await pause(30 + 40 * Math.abs(Math.sin(n * 12.9898)))
      if (mine !== turn) return false
      ghost.textContent = text.slice(0, n)
      if (!isTaken) warm(form, n)
    }
    return true
  }

  /** The bar is empty again, unless someone has begun to write something else in it. */
  function settle(words = '') {
    form.classList.remove('is-sent')
    ghost.textContent = isTaken ? 'What do you need?' : ''
    if (field.value === words) field.value = ''
    form.classList.toggle('is-typed', field.value !== '')
    warm(form, field.value.trim().length)
    if (document.activeElement !== field) her.mood = 'neutral'
  }

  /** Whoever asks last is the one who gets it. False when that was someone else. */
  async function become(world: WorldId, words = '') {
    const mine = ++sent
    fill(form)
    form.classList.add('is-sent')
    her.mood = 'happy'
    await pause(reducesMotion() ? 0 : 300)
    if (mine !== sent) return false
    show()?.become(hero, world, false, send.getBoundingClientRect())
    ready.forEach(b => b.setAttribute('aria-pressed', String(b.dataset['go'] === world)))
    await pause(reducesMotion() ? 0 : 900)
    if (mine !== sent) return false
    settle(words)
    return true
  }

  /** Nobody has touched it yet: it shows what it does, twice round at the most. */
  async function byItself() {
    const isLooking = () => show()?.here === hero && !document.hidden
    const until = async (is: () => boolean) => { while (!is() && !isTaken) await pause(250) }
    for (let round = 0; round < ROUNDS; round++) {
      // The first line is there from the start.
      if (round) await pause(1600)
      else warm(form, ghost.textContent!.length)
      for (const b of ready) {
        await until(isLooking)
        if (isTaken || (!(b === ready[0] && !round) && !await type(b.dataset['ask']!))) return
        await pause(round || b !== ready[0] ? 420 : 1100)
        await until(isLooking)
        if (isTaken || !await become(b.dataset['go'] as WorldId)) return
        await pause(STAYS)
      }
      await until(isLooking)
      if (isTaken) return
      show()!.become(hero, 'start')
      ready.forEach(b => b.setAttribute('aria-pressed', 'false'))
    }
    if (!isTaken) void type(ready[0]!.dataset['ask']!)
  }

  /** Someone is here: from now on only what they ask for happens. */
  function take() {
    if (isTaken) return
    isTaken = true
    turn++
    sent++
    settle()
  }

  async function go(words: string) {
    take()
    turn++
    const found = placeFor(words)
    if (!found) {
      answer.textContent = SORRY
      her.mood = 'curious'
      return
    }
    answer.textContent = ''
    field.value = words
    form.classList.add('is-typed')
    field.blur()
    if (!show()) {
      // The live phone hasn't come, or never will: its own part of the page has the same app in pictures.
      document.querySelector(`[data-world=${found.go}]`)!.scrollIntoView()
      return
    }
    if (await become(found.go, words)) answer.textContent = matchMedia('(pointer: coarse)').matches ? 'Done. Tap the phone to use it.' : 'Done. The phone works, so try it.'
  }

  for (const b of ready) {
    const point = () => { take(); lookAt(her, b); if (!field.value) void type(b.dataset['ask']!) }
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') point() })
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) point() })
    b.addEventListener('click', () => { at = ready.indexOf(b); void go(b.dataset['ask']!) })
  }
  field.addEventListener('focus', () => { take(); her.mood = 'listening'; lookAt(her, field) })
  field.addEventListener('blur', () => { if (!form.classList.contains('is-sent')) her.mood = 'neutral' })
  field.addEventListener('input', () => {
    warm(form, field.value.trim().length)
    answer.textContent = ''
    form.classList.toggle('is-typed', field.value !== '')
  })
  form.addEventListener('submit', e => {
    e.preventDefault()
    // An empty bar asks for the next of the four.
    void go(field.value.trim() || ready[at++ % ready.length]!.dataset['ask']!)
  })
  warm(form, 0)
  if (!reducesMotion()) void byItself()
  return take
}
