// Runs every recorded screen in Playwright's WebKit with a stand-in for the app around it, and has each check itself.
// Playwright comes from site/, so install that first. Silent.
//   bun Modules/Page/tests/check.mjs [folder for screenshots]
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { documentFor } from '../src/document'
import recordings from '../../../tests/recordings.json'

const site = join(import.meta.dir, '../../../site')
const { webkit } = createRequire(join(site, 'package.json'))('playwright')
const [shots] = process.argv.slice(2)
const screens = recordings.flatMap(r => [...r.tabs, ...(r.more ? [r.more.tab] : [])].map(tab => ({ app: r.name, data: r.data, tab })))
const browser = await webkit.launch()
let failed = 0

async function check({ app, data, tab }) {
  const page = await browser.newPage({ viewport: { width: 390, height: 848 } })
  const html = documentFor({ code: tab.code, colours: { ...tab.light, dark: false }, data, person: 'Sam' })
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('.woff2')) return route.fulfill({ path: join(site, 'public/fonts', path), contentType: 'font/woff2' })
    return path === '/' ? route.fulfill({ body: html, contentType: 'text/html' }) : route.abort()
  })
  await page.addInitScript(() => {
    const node = new Proxy(function () {}, { get: (_, k) => k === 'currentTime' || k === 'sampleRate' ? 1 : k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : node, apply: () => node, set: () => true, construct: () => node })
    for (const k of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext']) window[k] = function () { return node }
    window.sent = []
    addEventListener('elpis-post', e => window.sent.push(JSON.parse(e.detail)))
  })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('http://page.test/')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800)
  if (shots) await page.screenshot({ path: join(shots, `${app} ${tab.name}.png`) })
  await page.evaluate(() => window.elpisReceive(JSON.stringify({ t: 'check' })))
  await page.mouse.click(100, 200)
  const sent = await page.evaluate(() => window.sent)
  const found = sent.find(m => m.t === 'checked')?.found, wrong = [...errors, ...sent.filter(m => m.t === 'oops').map(m => m.text)]
  if (!found) wrong.push('it did not check itself')
  if (!sent.some(m => m.t === 'touch')) wrong.push('it did not say where it was touched')
  if (wrong.length) failed++
  console.log(`${wrong.length ? 'FAIL' : 'ok  '}  ${app}: ${tab.name}  ${wrong.join('; ')}${found?.length ? ` it found: ${found.join('; ')}` : ''}`)
  await page.close()
}

try {
  while (screens.length) await Promise.all(screens.splice(0, 4).map(check))
} finally { await browser.close() }
process.exit(failed ? 1 : 0)
