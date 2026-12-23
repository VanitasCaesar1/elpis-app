/**
 * The player against the site's own film in Playwright WebKit: is every frame the right one, how soon is it there, and
 * does anything pile up. Not part of `bun test`: it takes half a minute and needs the frames the film was encoded from.
 *
 *   bun tests/reel.check.ts <folder with land/ and port/> [--cut land|port] [--codec av01|avc1]
 */
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { webkit } from 'playwright'
import type { Codec, CutName, Film } from '../src/film/film.d.ts'
import { measure } from './reel.page.ts'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { cut: { type: 'string', default: 'land' }, codec: { type: 'string' } } })
const [frames] = positionals, name = values.cut as CutName, site = join(import.meta.dirname, '..')
if (!frames) throw new Error('usage: bun tests/reel.check.ts <folder with land/ and port/> [--cut land|port] [--codec av01|avc1]')
const { cuts } = await Bun.file(join(site, 'src/film/film.json')).json() as Film, cut = cuts[name]!

const bundle = await Bun.build({ entrypoints: [join(site, 'src/film/reel.ts')], format: 'esm' })
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname
    if (path === '/') return new Response('<!doctype html><canvas style="width:960px"></canvas>', { headers: { 'content-type': 'text/html' } })
    if (path === '/reel.js') return new Response(bundle.outputs[0], { headers: { 'content-type': 'text/javascript' } })
    const file = Bun.file(path.startsWith('/film/') ? join(site, 'public', path) : join(frames, name, path))
    return await file.exists() ? new Response(file) : new Response('no', { status: 404 })
  },
})
const browser = await webkit.launch()
try {
  const page = await browser.newPage()
  page.on('pageerror', (error) => console.log('page error', error.message))
  await page.goto(server.url.href)
  const report = await page.evaluate(measure, { cut, move: 'rise', loop: 'guitar', codec: values.codec as Codec | undefined })
  console.log(JSON.stringify(report, null, 1))
  const wrong = [
    report.wrongFrames && `${report.wrongFrames} frames were not the ones asked for`,
    report.jumpMs.failed && `${report.jumpMs.failed} jumps never arrived`,
    report.meltExactOf60 < 50 && `only ${report.meltExactOf60} of 60 frames of a melt were exact`,
    report.decodedWhileStill && 'it decodes while standing still',
    (report.live.bitmaps || report.live.frames || report.live.decodersOpenAtEnd) && 'something is still open at the end',
  ].filter(Boolean)
  if (wrong.length) throw new Error(wrong.join('; '))
} finally {
  await browser.close()
  await server.stop(true)
}
