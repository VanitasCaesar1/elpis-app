// The last thing on the page. She is there when someone joins: she listens while the address is written, and is glad of it.
import type { Persona } from '../persona/persona.ts'
import { fill, lookAt, warm } from './ask.ts'
import type { WaitlistState } from './waitlist.ts'

export function join(form: HTMLFormElement, her: Persona, cheer: () => void) {
  const field = form.querySelector<HTMLInputElement>('[name=email]')!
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
    her.mood = 'happy'
    if (matchMedia('(pointer: coarse)').matches) field.blur()
    cheer()
  })
  warm(form, 0)
}
