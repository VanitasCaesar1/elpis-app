// The last thing on the page. She is there when someone joins: she listens while the address is written, and is glad of it.
import type { Stage } from '../stage/stage.ts'
import { fill, lookAt, warm } from './ask.ts'
import type { WaitlistState } from './waitlist.ts'

/** A phone's keyboard takes this long to go down. */
const KEYBOARD = 340

export function join(form: HTMLFormElement, { sun }: Stage) {
  const field = form.querySelector<HTMLInputElement>('[name=email]')!, { her } = sun
  field.addEventListener('focus', () => { her.mood = 'listening'; lookAt(her, field) })
  field.addEventListener('blur', () => { if (form.dataset['state'] !== 'done') her.mood = 'neutral' })
  field.addEventListener('input', () => {
    her.mood = 'listening'
    warm(form, field.value.trim().length)
  })
  form.addEventListener('waitlist', e => {
    const { detail } = e as CustomEvent<WaitlistState>
    if (detail === 'failed') her.mood = field.hasAttribute('aria-invalid') ? 'curious' : 'sad'
    if (detail !== 'done') return
    fill(form)
    her.rest()
    // On a phone she is behind the keyboard, and so may be what is said.
    const isTouch = matchMedia('(pointer: coarse)').matches
    if (isTouch) field.blur()
    setTimeout(() => sun.cheer(), isTouch ? KEYBOARD : 0)
  })
}
