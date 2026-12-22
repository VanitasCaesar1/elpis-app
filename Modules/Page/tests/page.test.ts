import { describe, expect, test } from 'bun:test'
import { documentFor, type PageDocument } from '../src/document'
import { parseMessage } from '../src/messages'
import { RUNTIME } from '../src/runtime.generated'

const colours = { bg: '#000000', fg: '#ffffff', accent: '#ff0000', dark: true }
const make = (part: Partial<PageDocument>) => documentFor({ code: '<p>hi</p>', colours, data: {}, person: '', ...part })
const script = (html: string) => html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'))
/** Runs the document's first script with a stand-in for the runtime, to read what it was handed. */
const given = (html: string) => {
  const source = script(html)
  const options = source.slice(`(${RUNTIME})(`.length, -1)
  return new Function(`return (${options})`)()
}

describe('documentFor', () => {
  test('the runtime is whole, parses, and cannot end its own script', () => {
    expect(RUNTIME).not.toContain('</script')
    expect(() => new Function(`(${RUNTIME})`)).not.toThrow()
    expect(script(make({})).startsWith(`(${RUNTIME})(`)).toBe(true)
  })

  test('data that looks like markup or breaks lines arrives as it was', () => {
    const data = { a: '</script><img src=x>', b: '<!--<script>', c: 'one\u2028two\u2029three' }
    const person = '</SCRIPT>'
    const html = make({ data, person })
    expect(script(html)).not.toContain('<!--')
    expect(script(html)).not.toMatch(/\u2028|\u2029/)
    expect(given(html)).toEqual({ colours, data, person })
  })

  test('a screen with its own </script> stays in the body, after the runtime', () => {
    const code = '<p>a</p><script>const s = "</" + "script>"</script><script>app.save()</script>\u2028<!-- x'
    const html = make({ code })
    expect(html.slice(html.indexOf('<body>'))).toBe(`<body>${code}</body></html>`)
  })

  test('elements that could load or nest are stripped from the screen', () => {
    const html = make({ code: '<iframe src=a></iframe><LINK rel=preconnect href=b><meta http-equiv=refresh content=0><object></object><embed><base href=c><p>kept</p>' })
    expect(html.slice(html.indexOf('<body>'))).toBe('<body><p>kept</p></body></html>')
  })

  test('null code is the draft page, and height is passed on', () => {
    expect(make({ code: null })).toContain('<div id="draft"')
    expect(given(make({ height: 848 })).height).toBe(848)
    expect(make({})).toContain('content="width=390, user-scalable=no"')
  })
})

describe('parseMessage', () => {
  const read = (m: unknown) => parseMessage(JSON.stringify(m))

  test('keeps the known messages and only their fields', () => {
    expect(read({ t: 'save', data: { n: 1 }, extra: 1 })).toEqual({ t: 'save', data: { n: 1 } })
    expect(read({ t: 'go', id: 'tune-up' })).toEqual({ t: 'go', id: 'tune-up' })
    expect(read({ t: 'did', label: 'x'.repeat(200) })).toEqual({ t: 'did', label: 'x'.repeat(80) })
    expect(read({ t: 'oops', text: 'boom' })).toEqual({ t: 'oops', text: 'boom' })
    expect(read({ t: 'checked', found: ['a', 3, null, 'b'] })).toEqual({ t: 'checked', found: ['a', 'b'] })
    expect(read({ t: 'drawn' })).toEqual({ t: 'drawn' })
    expect(read({ t: 'touch', x: 3, y: 4 })).toEqual({ t: 'touch', x: 3, y: 4 })
  })

  test('drops everything else', () => {
    for (const bad of ['', '{', 'null', '1', '"save"', '[]', '{}', '{"t":"escape"}', '{"t":"__proto__"}', '{"t":"constructor"}'])
      expect(parseMessage(bad)).toBeNull()
    for (const bad of [
      { t: 'save', data: [] }, { t: 'save', data: null }, { t: 'save', data: 'x' }, { t: 'go', id: '../x' }, { t: 'go', id: 4 },
      { t: 'did', label: '' }, { t: 'did' }, { t: 'oops', text: {} }, { t: 'checked', found: 'x' }, { t: 'touch', x: '1', y: 2 },
      { t: 'touch', x: null, y: 2 },
    ])
      expect(read(bad)).toBeNull()
    expect(parseMessage('{"t":"touch","x":1e999,"y":0}')).toBeNull()
  })
})
