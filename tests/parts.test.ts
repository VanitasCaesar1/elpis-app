import { afterAll, describe, expect, test } from 'bun:test'
import { edited } from '../src/brain/brain'
import { parseIcon } from '../src/brain/icon'
import { BLANK, createState, newApp, newMe } from '../src/brain/store'
import { blocksOf, canLookAt, levelOf } from '../src/stage/play'
import { call, setServer } from '../src/brain/talk'
import recordings from './recordings.json'
import { start } from './pretend'

describe('talking', () => {
  const text = 'né 漢字 🎸 👩‍👩‍👧 fin'
  const lines = new TextEncoder().encode(JSON.stringify({ more: text }) + '\n' + JSON.stringify({ done: { text } }) + '\n')
  /** Sends the answer one byte at a time, so every character is cut in two somewhere. */
  const trickle = Bun.serve({
    port: 0,
    fetch: () => new Response(new ReadableStream({
      async start(c) {
        for (const byte of lines) {
          c.enqueue(new Uint8Array([byte]))
          await Bun.sleep(1)
        }
        c.close()
      },
    })),
  })
  afterAll(() => trickle.stop(true))

  test('characters split across pieces arrive whole', async () => {
    setServer(`http://127.0.0.1:${trickle.port}/`)
    const seen: string[] = []
    const done = await call<{ text: string }>('/api/plan', {}, new AbortController().signal, (m) => seen.push(m.more!))
    expect(done.text).toBe(text)
    expect(seen).toEqual([text])
  })

  test('the pretend server refuses another origin', async () => {
    const server = start({ port: 0 })
    const res = await fetch(server.url + '/api/plan', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'null' }, body: '{}' })
    expect(res.status).toBe(403)
    server.stop()
  })

  test('recordings carry no name', () => {
    expect(JSON.stringify(recordings)).not.toContain('Chak')
  })
})

describe('keeping', () => {
  test('gives up Undo history when there is no room, then says so once', () => {
    let room = 2000
    let full = 0
    const map = new Map<string, string>()
    const state = createState({ get: (k) => map.get(k), set: (k, v) => { if (v.length > room) throw new Error('full'); map.set(k, v) } }, () => full++)
    const a = state.cur()
    a.past = Array.from({ length: 8 }, (_, i) => ({ label: 'x'.repeat(400) + i, before: a.ui }))
    state.changed()
    state.flush()
    expect(JSON.parse(map.get('elpis-1')!).apps[0].past.length).toBe(2)
    room = 10
    state.changed()
    state.flush()
    a.want = 'w'
    state.changed()
    state.flush()
    expect(full).toBe(1)
  })

  test('rubbish on disk starts fresh', () => {
    const state = createState(new Map([['elpis-1', '{']]))
    state.recall()
    expect(state.me.apps.length).toBe(newMe().apps.length)
    expect(newApp().id).not.toBe(newApp().id)
  })
})

test('edits must match exactly once', () => {
  expect(edited('a b c', '<edit><find> b </find><replace> $& </replace></edit>')).toBe('a $& c')
  expect(() => edited('a a', '<edit><find>a</find><replace>b</replace></edit>')).toThrow('2 times')
  expect(edited('x', '```html\n<style></style>\n```')).toBe('<style></style>')
  expect(() => edited('x', 'sorry')).toThrow()
})

describe('icons', () => {
  test('every recorded icon is read', () => {
    for (const r of recordings) for (const t of r.tabs) {
      const source = t.icon!.match(/<(path|rect|circle|ellipse|line|polyline|polygon)\b/g)!.length
      expect(parseIcon(t.icon).length).toBeGreaterThanOrEqual(source)
    }
  })

  test('shapes, inherited paint and transforms', () => {
    const [rect, circle] = parseIcon("<g fill='red' stroke='currentColor' stroke-width='2' opacity='.5' transform='translate(2 3)'><rect x='1' y='1' width='4' height='6' rx='1' transform='scale(2)'/><circle cx='5' cy='5' r='2' fill='rgb(0,128,255)' opacity='0.5'/></g>", '#112233')
    expect(rect).toMatchObject({ fill: '#FF0000', stroke: '#112233', strokeWidth: 2, opacity: 0.5, transform: [2, 0, 0, 2, 2, 3] })
    expect(rect!.d).toStartWith('M2 1h2a1 1 0 0 1 1 1v4')
    expect(circle).toMatchObject({ fill: '#0080FF', opacity: 0.25, d: 'M3 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' })
  })

  test('lines, polygons, dashes and split opacity', () => {
    const got = parseIcon('<line x2="4" y2="4" stroke="#abc" stroke-linecap="round" stroke-dasharray="2 1" fill="none"/><polygon points="0,0 4,0 4,4" fill-rule="evenodd" stroke="#000" fill-opacity=".2"/><polyline points="0 0 1 1 2"/>')
    expect(got[0]).toMatchObject({ d: 'M0 0L4 4', stroke: '#AABBCC', fill: null, lineCap: 'round', dash: [2, 1] })
    expect(got.slice(1, 3).map((s) => [s.fill, s.stroke, s.opacity])).toEqual([['#000000', null, 0.2], [null, '#000000', 1]])
    expect(got[1]).toMatchObject({ d: 'M0 0L4 0 4 4z', fillRule: 'evenodd' })
    expect(got[3]!.d).toBe('M0 0L1 1')
  })

  test('hostile and broken input', () => {
    const got = parseIcon('<script>alert(1)</script><style>*{}</style><svg><path d="M0 0h1"/></svg><image href="http://x"/><foreignObject><rect width="1" height="1"/></foreignObject><!-- <path d="M0 0h1"/> --><rect width="2" height="2" fill="url(#a)" onload="x()" style="fill:red"/><path d="M0 0 L"/><path d="javascript:1"/><path d="L1 1"/><circle r="-1"/><circle r="1e999"/><rect width="50%" height="2"/>')
    expect(got.map((s) => [s.d, s.fill])).toEqual([['M0 0h2v2h-2z', '#000000']])
    for (const bad of ['<rect', '<g>', '</g>', '<rect x=1/>', 'a < b', '<g></path>', 'x'.repeat(20_001)]) {
      expect(parseIcon(bad)).toMatchObject([{ fill: '#17131F', d: 'M5 15a11 11 0 1 0 22 0a11 11 0 1 0 -22 0z' }])
    }
    expect(parseIcon(undefined)).toEqual([])
    expect(parseIcon('<circle r="1"/>'.repeat(300)).length).toBe(200)
    expect(parseIcon('<g>'.repeat(2500) + '<circle r="1"/>' + '</g>'.repeat(2500)).length).toBe(1)
    expect(parseIcon('<path d="M1 1a2 2 0 011 1z" fill="constructor"/>')[0]!.fill).toBe('#000000')
    const before = performance.now()
    parseIcon('<path d="M' + ' '.repeat(19_000) + '!"/>')
    parseIcon('<g ' + ' '.repeat(19_000))
    expect(performance.now() - before).toBeLessThan(1500)
  })
})

describe('while an app is made', () => {
  const app = (...said: string[]) => ({ ...newApp(), talk: said.flatMap((text) => [{ who: 'me' as const, text }, { who: 'ai' as const, text: 'And?' }]) })
  const texts = (a: ReturnType<typeof app>) => blocksOf(a).map((b) => b.text)

  test('what they said falls in as words', () => {
    expect(texts(app('Learn guitar', 'A few chords'))).toEqual(['Learn', 'guitar', 'A', 'few', 'chords'])
    expect(texts(app('app for tracking my houseplants watering, I have 6 plants and forget them'))).toEqual(['tracking', 'houseplants', 'watering', '6', 'plants', 'forget'])
    expect(texts(app('Écrire en français 漢字!'))).toEqual(['Écrire', 'en', 'français', '漢字'])
    expect(texts(app('🎸 — …'))).toEqual([])
    expect(texts(app('Run 3.5 km at 7:30'))).toEqual(['Run', '3.5', 'km', '7:30'])
    expect(texts(app('Save $1,500 by June, or/and more.'))).toEqual(['Save', '$1,500', 'June', 'more'])
    expect(texts(app('ఫోన్\u200cలో Übungsstundenplanung'))).toEqual(['ఫోన్\u200cలో', 'Übungsstundenplanung'])
    expect(blocksOf(app('我想学吉他 now'), (w) => w.match(/../gu) ?? []).map((b) => b.text)).toEqual(['我想', '学吉', 'now'])
    expect(texts(app('i do not have an app for that'))).toEqual(['i', 'do', 'not', 'have', 'an', 'app'])
  })

  test('there are never too many, and the newest stay', () => {
    const a = app('one two three four', 'five six seven', 'eight nine ten eleven')
    expect(texts(a)).toHaveLength(9)
    expect(texts(a).at(-1)).toBe('eleven')
    expect(new Set(blocksOf(a).map((b) => b.id)).size).toBe(9)
  })

  test('a ball only gets fuller, and is full only when the screen is finished', () => {
    const tab = { id: 'a', name: 'A', light: BLANK, dark: BLANK }
    const levels = [0, 1, 500, 4000, 11_999, 12_000, 16_000, 90_000].map((n) => levelOf(tab, n))
    expect(levels).toEqual([...levels].sort((x, y) => x - y))
    expect(levels.at(-1)!).toBeLessThan(1)
    expect(levelOf({ ...tab, code: '<style></style>' }, 10)).toBe(1)
  })
})

describe('a draft', () => {
  test('is only worth looking at once its style is whole and something is drawn', () => {
    const style = `<style>${'a{color:red}'.repeat(200)}`
    expect(canLookAt(style)).toBeFalse()
    expect(canLookAt(`${style}</style><h1>Hi</h1>`)).toBeFalse()
    expect(canLookAt(`${style}</style>${'<p>Words</p>'.repeat(40)}`)).toBeTrue()
  })
})
