/**
 * The built site in a Chrome that darkens pages by itself, as Android's and some desktop ones can. It must leave ours alone.
 * GitHub runs it (.github/workflows/check.yml), because it needs a Chromium: `bunx playwright install chromium`.
 *
 *   bun run test:dark
 */
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'

const site = join(import.meta.dirname, '..'), port = 4300 + Math.floor(Math.random() * 90), url = `http://localhost:${port}`
const server = Bun.spawn(['bun', 'scripts/serve.ts', String(port)], { cwd: site, stdout: 'ignore' })
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-features=WebContentsForceDark', '--blink-settings=forceDarkModeEnabled=true'] })
// It does so when the visitor's system is dark. With less motion the page doesn't write in its bar by itself, which fills it with her light.
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark', reducedMotion: 'reduce' }), scale = await browser.newPage()

/** How light a spot is really painted, 0 to 255: asked of a picture, because styles don't tell what the browser did to them. */
async function light(on: Page, x: number, y: number) {
  const picture = (await on.screenshot({ clip: { x, y, width: 4, height: 4 } })).toString('base64')
  return scale.evaluate(async picture => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
    const canvas = new OffscreenCanvas(4, 4), c = canvas.getContext('2d')!
    c.drawImage(bitmap, 0, 0)
    return Math.round([...c.getImageData(1, 1, 1, 1).data.slice(0, 3)].reduce((a, b) => a + b) / 3)
  }, picture)
}
let isRight = true
const say = (what: string, is: number, ok: boolean) => { if (!ok) isRight = false; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}: ${is}`) }

for (let i = 0; i < 40 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100)
await page.setContent('<body style="background:#fff">')
const control = await light(page, 600, 600)
say('a page that says nothing is darkened, so this checks something', control, control < 60)

await page.goto(url)
const bar = await page.locator('.ask').boundingBox()
const inBar = await light(page, bar!.x + bar!.width * 0.7, bar!.y + bar!.height / 2)
say('the bar you write in stays white', inBar, inBar > 245)
await page.goto(`${url}/privacy`)
const paper = await light(page, 20, 700)
say('the privacy page stays white', paper, paper > 245)
await page.goto(`${url}/live/run/run`)
await page.waitForTimeout(500)
const run = await light(page, 20, 700)
say('a live screen keeps its colour', run, run > 110)

await browser.close()
server.kill()
process.exit(isRight ? 0 : 1)
