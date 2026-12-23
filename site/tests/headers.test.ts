import { expect, test } from 'bun:test'
import astro from '../astro.config.mjs'

const headers = await Bun.file(new URL('../public/_headers', import.meta.url)).text()
/** What is set for a path, one header a line. */
const under = (path: string) => headers.split(/\n(?=\/)/).find(block => block.startsWith(`${path}\n`))!

test('the live screens get their fonts from the site by its full address', () => {
  // They are sandboxed. To Safari on iPhone 'self' names nobody there, and every font would be refused.
  expect(under('/live/*')).toContain(`font-src 'self' ${astro.site}`)
  expect(under('/fonts/*')).toContain('Access-Control-Allow-Origin: *')
})

test('nothing gets out of a live screen', () => {
  const policy = under('/live/*').match(/Content-Security-Policy: (.*)/)![1]!
  for (const part of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "frame-ancestors 'self'"]) expect(policy).toContain(part)
  // With allow-same-origin beside allow-scripts it could take off its own sandbox.
  expect(policy).toMatch(/sandbox allow-scripts allow-forms$/)
})

test('Cloudflare adds nothing to a page, and what is kept for longer says so once', () => {
  expect(under('/*')).toContain('no-transform')
  for (const path of ['/_astro/*', '/screens/*', '/fonts/*']) expect(under(path)).toMatch(/! Cache-Control\n {2}Cache-Control: public, max-age=\d+/)
})
