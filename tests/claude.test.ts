import { describe, expect, test } from 'bun:test'
import { createBrain } from '../src/brain/brain'
import { call, NO_KEY, setLine, setServer } from '../src/brain/talk'
import { createClaude } from '../src/claude/claude'
import { pretendStage } from './stage'

const colours = { bg: '#102030', fg: '#FFFFFF', accent: '#FFD23F' }
const tab = (id: string) => ({ id, work: 'build', name: id, icon: '<circle cx="16" cy="15" r="9" fill="#f00"/>', light: colours, dark: colours, doing: `Making ${id}`, brief: `The ${id} screen` })
const PLAN = { say: 'Write one thing down.', question: null, appName: 'Notes', look: 'Paper scraps', theme: 'light', data: '{"notes":[]}', screens: [tab('jot'), tab('today')], order: ['jot', 'today'], remove: [], openApp: null, deleteApp: false, ideas: ['Make it bigger'] }
const CODE = '<style>h1{font-size:60px}</style><h1>Jot</h1><script>app.on(()=>{})</script>'

type Ending = 'whole' | 'cut' | 'quiet'
/** Anthropic's own event stream, in pieces, ending as asked. */
function events(text: string, { stop = 'end_turn', ending = 'whole' as Ending, signal }: { stop?: string; ending?: Ending; signal?: AbortSignal } = {}) {
  const say = (type: string, body: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`
  const pieces = text.match(/[\s\S]{1,40}/g) ?? []
  const all = [
    say('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }),
    say('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
    ...pieces.map((p) => say('content_block_delta', { index: 0, delta: { type: 'text_delta', text: p } })),
    say('content_block_stop', { index: 0 }),
    say('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } }),
    say('message_stop', {}),
  ]
  const sent = ending === 'whole' ? all : all.slice(0, Math.ceil(all.length * 0.7))
  return new Response(new ReadableStream({
    async start(c) {
      signal?.addEventListener('abort', () => { try { c.error(new DOMException('aborted', 'AbortError')) } catch {} })
      for (const e of sent) {
        c.enqueue(new TextEncoder().encode(e))
        await Bun.sleep(4)
      }
      if (ending === 'cut') c.error(new Error('The network connection was lost.'))
      else if (ending === 'whole') c.close()
    },
  }), { headers: { 'content-type': 'text/event-stream' } })
}

type Answer = (body: any, signal: AbortSignal) => Response
function phone(answer: Answer) {
  setServer(null)
  const asked: any[] = []
  const phone = { away: false, leaves: 0, backs: 0 }
  const claude = createClaude({
    key: 'test-key',
    fetch: (async (_: string, init: any) => {
      const body = JSON.parse(init.body)
      asked.push({ ...body, headers: new Headers(init.headers) })
      return answer(body, init.signal)
    }) as never,
  })
  setLine({ claude, isAway: () => phone.away, leaves: () => phone.leaves, back: async () => { phone.backs++; phone.away = false } })
  return { asked, phone, claude }
}
const isPlan = (body: any) => !!body.output_config?.format
const no = new AbortController().signal

describe('asking Claude from the phone', () => {
  test('makes a whole app with no server', async () => {
    const { asked } = phone((b) => events(isPlan(b) ? JSON.stringify(PLAN) : CODE))
    const stage = pretendStage()
    const brain = createBrain(stage, { store: new Map() })
    await brain.ask('ADHD notes app')
    const a = brain.cur()
    expect(a.ui.name).toBe('Notes')
    expect(a.ui.tabs.map((t) => [t.id, t.code])).toEqual([['jot', CODE], ['today', CODE]])
    expect(asked.map((r) => r.model).sort()).toEqual(['claude-sonnet-5-6', 'claude-sonnet-5-6', 'claude-sonnet-5-6'])
    expect([...asked[0].headers.values()].some((v: string) => v.includes('test-key'))).toBeTrue()
    expect(asked[0].messages.at(-1).content).toContain('ADHD notes app')
  })

  test('a phone without a key says so and gives the words back', async () => {
    setServer(null)
    setLine({ claude: null, isAway: () => false, leaves: () => 0, back: async () => {} })
    const stage = pretendStage()
    const brain = createBrain(stage, { store: new Map() })
    await brain.ask('ADHD notes app')
    expect(brain.cur().sorry).toBe(NO_KEY)
    expect(brain.cur().job).toBeNull()
  })

  test('no network is said plainly, and not tried for ever', async () => {
    const { asked } = phone(() => { throw new TypeError('The Internet connection appears to be offline.') })
    const brain = createBrain(pretendStage(), { store: new Map() })
    await brain.ask('ADHD notes app')
    expect(brain.cur().sorry).toBe('Can’t reach Claude. Check the connection and send it again.')
    expect(asked.length).toBe(3)
  }, 15_000)

  test('a refused key is said plainly', async () => {
    phone(() => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 }))
    expect(call('/api/plan', { app: {}, message: 'x' }, no)).rejects.toThrow('The API key was refused.')
  })

  test('a screen cut off half way is written again from the start', async () => {
    let screens = 0
    phone((b) => isPlan(b) ? events(JSON.stringify(PLAN)) : events(CODE.repeat(4), { ending: ++screens === 1 ? 'cut' : 'whole' }))
    const heard: any[] = []
    const res = await call<{ code: string }>('/api/screen', { app: { name: 'Notes', look: '', data: {}, screens: [] }, brief: 'b', screen: { id: 'jot', name: 'jot', light: colours, dark: colours } }, no, (u) => heard.push(u))
    expect(res.code).toBe(CODE.repeat(4))
    expect(heard.some((u) => u.again)).toBeTrue()
    expect(screens).toBe(2)
  })

  test('leaving the app while it thinks starts the same request again on return', async () => {
    let plans = 0
    const made = phone((b) => {
      if (!isPlan(b)) return events(CODE)
      if (++plans === 1) {
        made.phone.away = true
        made.phone.leaves++
        return events(JSON.stringify(PLAN), { ending: 'cut' })
      }
      return events(JSON.stringify(PLAN))
    })
    const brain = createBrain(pretendStage(), { store: new Map() })
    await brain.ask('ADHD notes app')
    while (brain.cur().job) await Bun.sleep(10)
    const a = brain.cur()
    expect(made.phone.backs).toBe(1)
    expect(plans).toBe(2)
    expect(a.sorry).toBeNull()
    expect(a.ui.tabs.map((t) => [t.id, !!t.code, !!t.failed])).toEqual([['jot', true, false], ['today', true, false]])
    expect(a.talk.filter((m) => m.who === 'me').map((m) => m.text)).toEqual(['ADHD notes app'])
  })

  test('a request that keeps dropping is given up on', async () => {
    let plans = 0
    phone(() => { plans++; return events(JSON.stringify(PLAN), { ending: 'cut' }) })
    const brain = createBrain(pretendStage(), { store: new Map() })
    await brain.ask('ADHD notes app')
    while (brain.cur().job) await Bun.sleep(10)
    await Bun.sleep(20)
    expect(plans).toBe(4)
    expect(brain.cur().sorry).toBe('Can’t reach Claude. Check the connection and send it again.')
  })

  test('a line that broke while they were away, noticed only once they are back, is tried again', async () => {
    let tries = 0
    const made = phone(() => {
      if (++tries <= 3) {
        made.phone.leaves++
        throw new TypeError('The network connection was lost.')
      }
      return events(CODE)
    })
    const res = await call<{ code: string }>('/api/screen', { app: { name: 'Notes', look: '', data: {}, screens: [] }, brief: 'b', screen: { id: 'jot', name: 'jot', light: colours, dark: colours } }, no)
    expect(res.code).toBe(CODE)
  }, 15_000)

  test('words that wait are sent once, however often the line drops', async () => {
    let plans = 0
    const made = phone((b) => isPlan(b) ? events(JSON.stringify(PLAN), { ending: ++plans <= 2 ? 'cut' : 'whole' }) : events(CODE))
    const brain = createBrain(pretendStage(), { store: new Map() })
    const asking = brain.ask('ADHD notes app')
    await Bun.sleep(20)
    void brain.ask('make it blue')
    await asking
    const until = Date.now() + 4000
    while ((brain.cur().job || plans < 4) && Date.now() < until) await Bun.sleep(10)
    const said = made.asked.filter(isPlan).map((r) => String(r.messages.at(-1).content).split('\n').at(-1))
    expect(said).toEqual(['ADHD notes app', 'ADHD notes app', 'ADHD notes app', 'make it blue'])
    expect(brain.cur().talk.filter((m) => m.who === 'me').map((m) => m.text)).toEqual(['ADHD notes app', 'make it blue'])
  })

  test('a refusal half way ends the screens it had begun', async () => {
    let cut = 0
    phone((b, signal) => {
      if (isPlan(b)) return events(JSON.stringify(PLAN).padEnd(6000), { stop: 'refusal' })
      signal.addEventListener('abort', () => cut++)
      return events(CODE, { ending: 'quiet', signal })
    })
    const brain = createBrain(pretendStage(), { store: new Map() })
    await brain.ask('ADHD notes app')
    await Bun.sleep(20)
    expect(cut).toBeGreaterThan(0)
    expect(brain.cur().sorry).toBe('I can’t help with that one.')
  })

  test('Claude being overloaded half way is said as it is', async () => {
    phone(() => new Response('event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n', { headers: { 'content-type': 'text/event-stream' } }))
    expect(call('/api/plan', { app: {}, message: 'x' }, no)).rejects.toThrow('Claude is busy.')
  })

  test('Stop ends the request itself', async () => {
    let cut = false
    phone((_, signal) => { signal.addEventListener('abort', () => { cut = true }); return events(JSON.stringify(PLAN), { ending: 'quiet', signal }) })
    const brain = createBrain(pretendStage(), { store: new Map() })
    const asking = brain.ask('ADHD notes app')
    await Bun.sleep(60)
    brain.stop()
    await asking
    expect(cut).toBeTrue()
    expect(brain.cur().job).toBeNull()
    expect(brain.cur().sorry).toBeNull()
  })

  test('a refusal is an answer', async () => {
    phone(() => events('no', { stop: 'refusal' }))
    const res = await call<{ plan: unknown; say: string }>('/api/plan', { app: {}, message: 'x' }, no)
    expect(res).toEqual({ plan: null, say: 'I can’t help with that one.' })
  })
})
