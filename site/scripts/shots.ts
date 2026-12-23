// The pictures on the phone's glass, for while it turns: each is the page's own phone, standing still, at two and a half times its size.
//   bun run shots
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { webkit } from 'playwright'
import sharp from 'sharp'
import { WORLDS } from '../src/live/worlds.ts'

const site = join(import.meta.dir, '..'), out = join(site, 'public/screens')
const built = await Bun.build({ entrypoints: [join(import.meta.dir, 'shots.page.ts')], target: 'browser', define: { 'import.meta.env.DEV': 'true' } })
if (!built.success) throw new Error(built.logs.join('\n'))
const text = async (kind: string) => (await built.outputs.find(o => o.path.endsWith(kind))?.text()) ?? ''
const [js, css, base] = await Promise.all([text('.js'), text('.css'), Bun.file(join(site, 'src/styles/base.css')).text()])
const html = `<!doctype html><meta charset="utf-8"><style>${base}\n${css}\nbody{width:390px;height:844px;overflow:hidden}.ph{position:absolute;left:0;top:0}</style><body><script type="module" src="/shots.js"></script>`
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/') return new Response(html, { headers: { 'content-type': 'text/html' } })
    if (pathname === '/shots.js') return new Response(js, { headers: { 'content-type': 'text/javascript' } })
    const file = Bun.file(join(site, 'public', pathname))
    return await file.exists() ? new Response(file, { headers: { 'access-control-allow-origin': '*' } }) : new Response(null, { status: 404 })
  },
})
await mkdir(out, { recursive: true })
const browser = await webkit.launch()
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.5, reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => console.error(error.message))
  // Nothing here may be heard.
  await page.addInitScript(() => { Object.assign(window, { AudioContext: undefined, webkitAudioContext: undefined }) })
  for (const [id, world] of Object.entries(WORLDS).filter(([id]) => id !== 'ink')) {
    await page.goto(`http://localhost:${server.port}/?${id}`)
    await page.waitForSelector('body.is-ready', { state: 'attached' })
    const png = await page.screenshot({ type: 'png' })
    const file = join(out, `${world.picture}.webp`)
    await sharp(png).webp({ quality: 88, smartSubsample: true }).toFile(file)
    console.log(world.picture, Math.round(Bun.file(file).size / 1024), 'KB')
  }
} finally {
  await browser.close()
  await server.stop(true)
}
