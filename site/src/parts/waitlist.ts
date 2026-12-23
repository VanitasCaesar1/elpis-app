// Sends any <form data-waitlist> without leaving the page. Without script the form posts as usual.
// It needs inputs named email and wl_hp, a submit button and an aria-live element marked data-said.
import { cleanEmail, MSG } from '../../functions/api/waitlist.js'

export type WaitlistState = 'sending' | 'done' | 'failed'

const SENDING = 'Sending…'
const DONE = 'You’re on the list.'
const ALREADY = 'You’re already on the list.'
const OFFLINE = 'You’re offline. Connect to the internet and try again.'
const PATIENCE = 10_000

/** Addresses that got through from this page. Kept in memory only. */
const sent = new Set<string>()

/** The reason the server gave, or a general one when the answer isn't ours. */
async function post(url: string, email: string, trap: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, wl_hp: trap }),
      signal: AbortSignal.timeout(PATIENCE),
    })
    const answer = await response.json() as { ok?: boolean, error?: string }
    return response.ok && answer.ok ? null : answer.error ?? MSG.down
  } catch {
    return navigator.onLine ? MSG.down : OFFLINE
  }
}

function enhance(form: HTMLFormElement): void {
  const input = form.elements.namedItem('email') as HTMLInputElement
  const trap = form.elements.namedItem('wl_hp') as HTMLInputElement | null
  const button = form.querySelector<HTMLButtonElement>('[type=submit]')
  const said = form.querySelector<HTMLElement>('[data-said]')!
  let isSending = false
  // Our own words, not the browser's bubble.
  form.noValidate = true

  const tell = (words: string, state?: WaitlistState) => {
    said.textContent = words
    if (!state) return
    form.dataset['state'] = state
    form.dispatchEvent(new CustomEvent<WaitlistState>('waitlist', { detail: state, bubbles: true }))
  }

  input.addEventListener('input', () => {
    if (isSending) return
    input.removeAttribute('aria-invalid')
    delete form.dataset['state']
    said.textContent = ''
  })

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (isSending) return
    const email = cleanEmail(input.value)
    if (!email) {
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return tell(MSG.bad, 'failed')
    }
    input.removeAttribute('aria-invalid')
    if (sent.has(email)) return tell(ALREADY, 'done')
    if (!navigator.onLine) return tell(OFFLINE, 'failed')

    isSending = true
    // Not disabled, which would throw the keyboard's focus away.
    button?.setAttribute('aria-disabled', 'true')
    tell(SENDING, 'sending')
    const error = await post(form.action, email, trap?.value ?? '')
    isSending = false
    button?.removeAttribute('aria-disabled')
    if (error) return tell(error, 'failed')
    sent.add(email)
    tell(DONE, 'done')
  })
}

document.querySelectorAll<HTMLFormElement>('form[data-waitlist]').forEach(enhance)
