// POST /api/waitlist, called by ../worker.js.
// Keeps an email address and the time it joined, nothing else. No IP, no user agent.
// Bindings: WAITLIST, the Durable Object in ../index.js that keeps the list, and DOOR, the limit on how often one address may join.
// The form's script imports cleanEmail and MSG too, so both ends judge and word things the same way.

const MAX_BODY = 4096
const MAX_EMAIL = 254
export const TABLE = 'CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, at TEXT NOT NULL) WITHOUT ROWID'
export const ADD = 'INSERT INTO waitlist (email, at) VALUES (?, ?) ON CONFLICT (email) DO NOTHING'
const SHAPE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/

export const MSG = {
  bad: 'That doesn’t look like an email address.',
  send: 'Please enter your email address.',
  down: 'Something went wrong. Please try again in a minute.',
  setup: 'The waitlist isn’t open yet.',
  busy: 'Too many tries. Please try again in a minute.',
}
const STATUS = { bad: 400, send: 400, down: 503, setup: 500, busy: 429 }
const SHOWN = { bad: 'bad', send: 'bad', down: 'down', setup: 'down', busy: 'down' }

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } })
const back = location => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } })

// Script posts get JSON. A plain form post gets sent back to the page, which shows the message
// at the #wl-bad or #wl-down anchor, so nobody lands on a bare JSON page.
const fail = (code, form) => form
  ? back(`/?wl=${SHOWN[code]}#wl-${SHOWN[code]}`)
  : json({ ok: false, error: MSG[code] }, STATUS[code])

export function cleanEmail(value) {
  if (typeof value !== 'string') return null
  // What can't be seen came along when it was pasted.
  const email = value.replace(/\p{C}/gu, '').trim().toLowerCase()
  if (!email || email.length > MAX_EMAIL || !SHAPE.test(email)) return null
  // Nor does it end in the full stop of a sentence, or in a slash.
  if (/[^\p{L}\p{M}\p{N}]$/u.test(email)) return null
  const [local, domain] = email.split('@')
  if (local.length > 64 || domain.includes('..') || domain.startsWith('.') || domain.startsWith('-')) return null
  return email
}

async function read(request) {
  const type = (request.headers.get('content-type') || '').toLowerCase()
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) throw new Error('too large')
  if (type.includes('application/json')) {
    const text = await request.text()
    if (text.length > MAX_BODY) throw new Error('too large')
    const data = JSON.parse(text)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not an object')
    return { data, form: false }
  }
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await request.formData()
    return { data: Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string')), form: true }
  }
  throw new Error('unsupported type')
}

/** Another site can't post for someone else. Same-origin pages and plain tools (no headers) pass. */
function isForeign(request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return true
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).host !== new URL(request.url).host
  } catch {
    return true
  }
}

/** Who is asking, for the limit only. An IPv6 home has a whole /64 of addresses, so its first half counts. */
export function door(ip) {
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.split('::'), groups = head ? head.split(':') : []
  if (tail !== undefined) groups.push(...Array(Math.max(0, 8 - groups.length - (tail ? tail.split(':').length : 0))).fill('0'), ...(tail ? tail.split(':') : []))
  return groups.slice(0, 4).map(group => parseInt(group, 16).toString(16)).join(':')
}

export async function onRequestPost({ request, env }) {
  if (isForeign(request)) return fail('send', false)

  let parsed
  try {
    parsed = await read(request)
  } catch {
    return fail('send', false)
  }
  const { data, form } = parsed

  // Same answer for a real join, a repeat and a bot, so nothing here shows who is listed.
  const ok = () => form ? back('/?joined=1#joined') : json({ ok: true })

  if (typeof data.wl_hp === 'string' && data.wl_hp.trim() !== '') return ok() // honeypot

  const email = cleanEmail(data.email)
  if (!email) return fail('bad', form)

  if (!env?.WAITLIST) return fail('setup', form)

  try {
    if (env.DOOR && !(await env.DOOR.limit({ key: door(request.headers.get('cf-connecting-ip') ?? '') })).success) return fail('busy', form)
    await env.WAITLIST.getByName('everyone').join(email, new Date().toISOString())
    return ok()
  } catch {
    return fail('down', form)
  }
}

export function onRequest() {
  return json({ ok: false, error: 'Use POST.' }, 405, { allow: 'POST' })
}
