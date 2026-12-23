import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyWaitlist } from '../../scripts/d1.js'
import { onRequestPost, onRequest } from './waitlist.js'

const emails = list => list.rows().map(row => row.email)
const post = (body, env, type = 'json') => {
  const init = type === 'json'
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }
  return onRequestPost({ request: new Request('https://elpis.example/api/waitlist', init), env })
}

test('an address that reads like SQL is only an address', async () => {
  const WAITLIST = emptyWaitlist()
  await post({ email: "x'--drop@table.waitlist" }, { WAITLIST })
  assert.deepEqual(emails(WAITLIST), ["x'--drop@table.waitlist"])
})

test('valid email is stored lowercased with the time only', async () => {
  const WAITLIST = emptyWaitlist()
  const res = await post({ email: '  Ada@Example.COM ' }, { WAITLIST })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.deepEqual(emails(WAITLIST), ['ada@example.com'])
  const [row] = WAITLIST.rows()
  assert.deepEqual(Object.keys(row), ['email', 'at'])
  assert.equal(new Date(row.at).toISOString(), row.at)
})

test('duplicate keeps the first record and answers the same', async () => {
  const WAITLIST = emptyWaitlist()
  const a = await post({ email: 'a@b.co' }, { WAITLIST })
  const first = WAITLIST.rows()
  await new Promise(r => setTimeout(r, 5))
  const b = await post({ email: 'A@B.co' }, { WAITLIST })
  assert.equal(b.status, a.status)
  assert.deepEqual(await b.json(), await a.json())
  assert.equal(first.length, 1)
  assert.deepEqual(WAITLIST.rows(), first)
})

test('invalid input answers 400 and stores nothing', async () => {
  const WAITLIST = emptyWaitlist()
  const long = 'a'.repeat(250) + '@b.co'
  for (const email of ['', 'nope', 'a@b', 'a b@c.de', '@x.co', 'a@@x.co', 'a@x.com.', 'a@x.com/', 'a@x.com?', long, 42, null, undefined]) {
    const res = await post({ email }, { WAITLIST })
    assert.equal(res.status, 400, String(email))
    const body = await res.json()
    assert.equal(body.ok, false)
    assert.equal(typeof body.error, 'string')
  }
  const garbage = await onRequestPost({ request: new Request('https://x.example/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' }), env: { WAITLIST } })
  assert.equal(garbage.status, 400)
  assert.equal(WAITLIST.rows().length, 0)
})

test('what was pasted along and can’t be seen is left out', async () => {
  const WAITLIST = emptyWaitlist()
  for (const email of ['a@x.com\u200b', '\ufeffb@x.com', 'c@xn--gwagen.இந்தியா']) assert.equal((await post({ email }, { WAITLIST })).status, 200, email)
  assert.deepEqual(emails(WAITLIST).sort(), ['a@x.com', 'b@x.com', 'c@xn--gwagen.இந்தியா'])
})

test('honeypot hit is dropped silently with 200', async () => {
  const WAITLIST = emptyWaitlist()
  const res = await post({ email: 'bot@x.co', wl_hp: 'Acme' }, { WAITLIST })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.equal(WAITLIST.rows().length, 0)
})

test('form post redirects 303 to /?joined=1#joined and stores', async () => {
  const WAITLIST = emptyWaitlist()
  const res = await post({ email: 'f@x.co', wl_hp: '' }, { WAITLIST }, 'form')
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/?joined=1#joined')
  assert.deepEqual(emails(WAITLIST), ['f@x.co'])
  const bot = await post({ email: 'g@x.co', wl_hp: 'x' }, { WAITLIST }, 'form')
  assert.equal(bot.status, 303)
  assert.equal(WAITLIST.rows().length, 1)
})

test('other methods answer 405 with Allow: POST', async () => {
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const res = onRequest({ request: new Request('https://x.example/api/waitlist', { method }) })
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('allow'), 'POST')
    assert.equal((await res.json()).ok, false)
  }
})

test('stored value carries no address of the visitor', async () => {
  const WAITLIST = emptyWaitlist()
  const request = new Request('https://x.example/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'UA-SECRET', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ email: 'p@q.co' }) })
  await onRequestPost({ request, env: { WAITLIST } })
  const raw = JSON.stringify(WAITLIST.rows())
  assert.ok(raw.includes('p@q.co') && !raw.includes('UA-SECRET') && !raw.includes('203.0.113.9'))
})

test('no database bound answers 500 as JSON and a redirect for a form', async () => {
  const a = await post({ email: 'a@b.co' }, {})
  assert.equal(a.status, 500)
  const b = await post({ email: 'a@b.co' }, {}, 'form')
  assert.equal(b.status, 303)
  assert.equal(b.headers.get('location'), '/?wl=down#wl-down')
})

test('a database that fails answers 503, or a redirect for a form', async () => {
  const failing = run => ({ prepare: () => ({ bind: () => ({ run }) }) })
  for (const run of [async () => { throw new Error('D1_ERROR: no such table') }, async () => ({ success: false })]) {
    const a = await post({ email: 'a@b.co' }, { WAITLIST: failing(run) })
    assert.equal(a.status, 503)
    assert.equal((await a.json()).ok, false)
    const b = await post({ email: 'a@b.co' }, { WAITLIST: failing(run) }, 'form')
    assert.equal(b.headers.get('location'), '/?wl=down#wl-down')
  }
})

test('a form post with a bad email goes back to the page', async () => {
  const WAITLIST = emptyWaitlist()
  const res = await post({ email: 'ada@localhost' }, { WAITLIST }, 'form')
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/?wl=bad#wl-bad')
  assert.equal(WAITLIST.rows().length, 0)
})

test('a body over the limit is refused and stores nothing', async () => {
  const WAITLIST = emptyWaitlist()
  const res = await post({ email: 'a@b.co', pad: 'x'.repeat(5000) }, { WAITLIST })
  assert.equal(res.status, 400)
  assert.equal(WAITLIST.rows().length, 0)
})

test('multipart posts work', async () => {
  const WAITLIST = emptyWaitlist()
  const body = new FormData()
  body.set('email', 'm@x.co')
  const res = await onRequestPost({ request: new Request('https://elpis.example/api/waitlist', { method: 'POST', body }), env: { WAITLIST } })
  assert.equal(res.status, 303)
  assert.deepEqual(emails(WAITLIST), ['m@x.co'])
})

test('a client-sent source is ignored', async () => {
  const WAITLIST = emptyWaitlist()
  await post({ email: 's@x.co', source: '<x>' }, { WAITLIST })
  assert.ok(!JSON.stringify(WAITLIST.rows()).includes('<x>'))
})

test('cross-site posts are refused', async () => {
  const WAITLIST = emptyWaitlist()
  const mk = headers => onRequestPost({ request: new Request('https://elpis.example/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: 'email=c@x.co' }), env: { WAITLIST } })
  assert.equal((await mk({ origin: 'https://evil.example' })).status, 400)
  assert.equal((await mk({ 'sec-fetch-site': 'cross-site' })).status, 400)
  assert.equal(WAITLIST.rows().length, 0)
  assert.equal((await mk({ origin: 'https://elpis.example', 'sec-fetch-site': 'same-origin' })).status, 303)
  assert.equal(WAITLIST.rows().length, 1)
})

test('an origin that is null or not a URL is refused', async () => {
  const WAITLIST = emptyWaitlist()
  for (const origin of ['null', 'nonsense']) {
    const request = new Request('https://elpis.example/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: '{"email":"n@x.co"}' })
    assert.equal((await onRequestPost({ request, env: { WAITLIST } })).status, 400)
  }
  assert.equal(WAITLIST.rows().length, 0)
})
