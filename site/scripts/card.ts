// The picture a link to the site shows, and the README's: the top of the built page, without its links.
//   bun run build && bun scripts/card.ts
import { join } from 'node:path'
import { webkit } from 'playwright'

const site = join(import.meta.dir, '..'), port = 4398
const server = Bun.spawn(['bun', join(site, 'scripts/serve.ts'), String(port)], { stdout: 'pipe' })
await server.stdout.getReader().read()
const browser = await webkit.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
  await page.goto(`http://localhost:${port}/`)
  await page.addStyleTag({ content: 'nav, .ready { visibility: hidden }' })
  await page.waitForFunction(() => document.documentElement.classList.contains('is-live'))
  await page.waitForTimeout(1200)
  const large = await page.screenshot({ type: 'png' })
  const small = Bun.spawn(['ffmpeg', '-v', 'error', '-y', '-i', '-', '-vf', 'scale=1200:630:flags=lanczos', '-q:v', '2', join(site, 'public/og.jpg')], { stdin: large })
  if (await small.exited) throw new Error('ffmpeg failed')
} finally {
  await browser.close()
  server.kill()
}
