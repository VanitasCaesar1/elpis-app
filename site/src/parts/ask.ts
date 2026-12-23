// The first thing on the page: the app's own ask bar. Four things can be asked for here, and each goes to where the film makes it.
import { clamp, pause } from '../stage/ease.ts'
import type { Stage } from '../stage/stage.ts'
import { reducesMotion } from '../phone/spring.ts'
import type { Persona } from '../persona/persona.ts'

/** The place in the film for what is asked, and the frame of the flight there where its own world begins. */
const READY: { go: string, from: number, heard: RegExp }[] = [
  { go: 'guitar', from: 0, heard: /guitar|\bchords?\b|\bstrum/ },
  // Running a shop or a book club is something else.
  { go: 'stadium', from: 60, heard: /\b5 ?k\b|\bjog(ging)?\b|\brunners?\b|\bmarathon|\b(to run|running)\b(?! (a|an|my|our|the)\b)/ },
  { go: 'floor', from: 56, heard: /spanish|espa[nñ]ol/ },
  { go: 'garden', from: 36, heard: /\bbasil\b|\bplants?\b(?!-)|\bherbs?\b|\bbalcony\b|\bgarden/ },
]
export const placeFor = (words: string) => READY.find(r => r.heard.test(words.toLowerCase()))
const SORRY = 'That one needs the app itself. On this page I can turn into the four below.'

/** Her light runs along a bar with the words, as it does in the app, and fills it when they are sent. */
export const warm = (bar: HTMLElement, letters: number) => bar.style.setProperty('--warm', String(letters ? clamp(0.3 + letters * 0.021, 0, 0.86) : 0.2))
export const fill = (bar: HTMLElement) => bar.style.setProperty('--warm', '1.04')
export function lookAt(her: Persona, el: Element) {
  const box = el.getBoundingClientRect()
  her.lookAt(box.left + box.width / 2, box.top + box.height / 2)
}

export function askBar(form: HTMLFormElement, stage: Stage) {
  const field = form.querySelector('input')!, ghost = form.querySelector<HTMLElement>('.ghost')!
  const answer = form.parentElement!.querySelector<HTMLElement>('.answer')!
  const ready = [...form.parentElement!.querySelectorAll<HTMLButtonElement>('[data-ask]')]
  const lines = ready.map(b => b.dataset['ask']!)
  const { her } = stage.sun
  let timer = 0, line = 0, isPointed = false, isBusy = false

  /** Types a line where the words will go, faint, then takes it away and types the next. */
  function type(text: string, isOne = false) {
    clearTimeout(timer)
    if (reducesMotion()) { ghost.textContent = text; return }
    let n = isOne ? 0 : ghost.textContent.length
    if (isOne) ghost.textContent = ''
    const back = () => {
      ghost.textContent = text.slice(0, --n)
      timer = window.setTimeout(n > 0 ? back : () => type(lines[line = (line + 1) % lines.length]!), n > 0 ? 18 : 380)
    }
    const on = () => {
      ghost.textContent = text.slice(0, ++n)
      if (n < text.length) timer = window.setTimeout(on, 34 + 46 * Math.abs(Math.sin(n * 12.9898)))
      else if (!isPointed) timer = window.setTimeout(back, 2100)
    }
    timer = window.setTimeout(on, isOne ? 0 : 380)
  }

  async function go(words: string, isByKey: boolean) {
    const found = placeFor(words)
    if (!found) {
      answer.textContent = SORRY
      her.mood = 'curious'
      return
    }
    if (isBusy) return
    isBusy = true
    clearTimeout(timer)
    answer.textContent = ''
    field.value = words
    ghost.textContent = ''
    form.classList.add('is-sent')
    fill(form)
    her.mood = 'happy'
    field.blur()
    stage.prepare(found.go)
    const { hands } = stage.ride
    await pause(reducesMotion() ? 0 : 620)
    if (stage.ride.hands === hands && await stage.go(found.go, found.from) && isByKey) void stage.toPhone(found.go)
    // Back as it was, for whoever scrolls up again.
    form.classList.remove('is-sent')
    field.value = ''
    warm(form, 0)
    her.mood = 'neutral'
    isBusy = false
    type(lines[line]!)
  }

  for (const b of ready) {
    const point = () => { isPointed = true; if (!field.value) type(b.dataset['ask']!, true); lookAt(her, b) }
    const leave = () => { isPointed = false; if (!field.value && !isBusy) timer = window.setTimeout(() => type(lines[line]!), 1500) }
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') point() })
    b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leave() })
    b.addEventListener('focus', point)
    b.addEventListener('blur', leave)
    b.addEventListener('click', e => void go(b.dataset['ask']!, !e.detail))
  }
  field.addEventListener('focus', () => { her.mood = 'listening'; lookAt(her, field) })
  field.addEventListener('blur', () => { if (!isBusy) her.mood = 'neutral' })
  field.addEventListener('input', () => {
    warm(form, field.value.trim().length)
    answer.textContent = ''
    form.classList.toggle('is-typed', field.value !== '')
  })
  form.addEventListener('submit', e => {
    e.preventDefault()
    // An empty bar asks for what it is suggesting.
    const words = field.value.trim() || lines[line]!
    void go(words, matchMedia('(pointer: fine)').matches)
  })
  warm(form, 0)
  type(lines[0]!)
}
