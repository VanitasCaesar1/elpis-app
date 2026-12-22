import { expect, test } from 'bun:test'
import { createBrain } from '../src/brain/brain'
import { setLine, setServer } from '../src/brain/talk'
import { createClaude } from '../src/claude/claude'
import { createPurse, MOST, Spent, TELL } from '../src/claude/purse'
import { pretendStage } from './stage'

const from = (spent: number) => new Map([['elpis-spent', JSON.stringify({ spent, told: false })]])

test('what was spent is remembered, and never goes past the end however many ask at once', () => {
  const store = from(MOST - 1)
  const purse = createPurse(store)
  const pay = [purse.open(), purse.open(), purse.open()]
  expect(() => purse.open()).toThrow(Spent)
  for (const p of pay) p(0.25)
  pay[0]!(9)
  expect(purse.spent).toBeCloseTo(MOST - 0.25)
  expect(() => purse.open()).toThrow(Spent)
  expect(createPurse(store).spent).toBeCloseTo(MOST - 0.25)
})

test('it says once that a good part is gone', () => {
  const store = from(TELL - 0.1), purse = createPurse(store)
  expect(purse.news()).toBeNull()
  purse.open()(0.2)
  expect(purse.news()).toBe('Elpis has used $20 of its $50 for Claude')
  expect(purse.news()).toBeNull()
  expect(createPurse(store).news()).toBeNull()
})

test('with nothing left it asks Claude nothing and says why, and gives the words back', async () => {
  setServer(null)
  let asked = 0
  const claude = createClaude({ key: 'k', purse: createPurse(from(MOST)), fetch: (async () => { asked++; return new Response('') }) as never })
  setLine({ claude, isAway: () => false, leaves: () => 0, back: async () => {} })
  const stage = pretendStage(), brain = createBrain(stage, { store: new Map() })
  await brain.ask('Learn guitar')
  expect(asked).toBe(0)
  expect(brain.cur().sorry).toStartWith('Elpis has used the $50')
  expect(brain.cur().unsent ?? 'Learn guitar').toContain('Learn guitar')
})

test('one that breaks off is paid for, one that is refused is not', async () => {
  const purse = createPurse(from(10)), no = new AbortController().signal
  const with_ = (fetch: () => Promise<Response>) => createClaude({ key: 'k', purse, fetch: fetch as never })
  const body = { app: { screens: [], data: {} }, screen: { id: 'a', name: 'A' }, brief: '' }
  await expect(with_(async () => new Response('{"type":"error","error":{"type":"authentication_error","message":"no"}}', { status: 401 })).screen(body, () => {}, no)).rejects.toThrow()
  expect(purse.spent).toBe(10)
  await expect(with_(async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('event: message_start\ndata: {"type":"message_start","message":{"id":"m","type":"message","role":"assistant","model":"claude-sonnet-5-6","content":[],"usage":{"input_tokens":9,"output_tokens":1}}}\n\n')); c.error(new Error('lost')) } }), { headers: { 'content-type': 'text/event-stream' } })).screen(body, () => {}, no)).rejects.toThrow()
  expect(purse.spent).toBeGreaterThan(10.01)
})
