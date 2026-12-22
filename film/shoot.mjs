// The site's cut, frame by frame.
//   node shoot.mjs still <folder> <segment:frame> …     those frames
//   node shoot.mjs marks <file.json>                    where the glass and the sun are in every frame
//   node shoot.mjs frames <folder> <segment:from-to> …  those runs of frames; frames that are there already stay
// As env: CUT=land|port  W and H (else the cut's own size)  K=0.5 (share of the samples)  ONLY=ABC (worlds)
import { existsSync, mkdirSync } from 'node:fs'
import http from 'node:http'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { webkit } from 'playwright'

const env = process.env, root = new URL('..', import.meta.url).pathname, SIZES = { land: [2560, 1280], port: [1080, 2160] }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2' }
const [, , mode, target, ...rest] = process.argv, [w, h] = SIZES[env.CUT ?? 'land'], W = Number(env.W ?? w), H = Number(env.H ?? Math.round((W * h) / w))

const server = http.createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))
  if (q.method === 'POST') {
    const parts = []
    for await (const c of q) parts.push(c)
    const file = join(target, path.replace(/^\/put\//, ''))
    await writeFile(`${file}.part`, Buffer.concat(parts))
    await rename(`${file}.part`, file)
    return r.end('ok')
  }
  try {
    const data = await readFile(join(root, path))
    r.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    r.end(data)
  } catch { r.writeHead(404); r.end() }
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const browser = await webkit.launch()
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 640 } })
  page.on('pageerror', e => console.error('page:', e.message))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && console.error(`${m.type()}:`, m.text().slice(0, 2000)))
  const args = new URLSearchParams({ w: W, h: H, ...(env.K ? { k: env.K } : {}), ...(env.N ? { n: env.N } : {}), ...(env.ONLY ? { only: env.ONLY } : {}) })
  await page.goto(`http://127.0.0.1:${server.address().port}/film/index.html?${args}`)
  await page.waitForFunction(() => window.film || window.failed, null, { timeout: 180000 })
  const failed = await page.evaluate(() => window.failed)
  if (failed) throw new Error(failed)
  const take = (name, k, file) => page.evaluate(([name, k, file]) => window.film.shoot(name, k).then(() => window.film.send(file, 'image/jpeg', 0.97)), [name, k, file])
  if (mode === 'marks') {
    const facts = await page.evaluate(() => window.film.facts), out = {}
    for (const s of facts.list) {
      if (env.ONLY && ![...s.worlds].every(x => env.ONLY.includes(x))) continue
      out[s.name] = await page.evaluate(([n, frames]) => Array.from({ length: frames }, (_, k) => window.film.marks(n, k)), [s.name, s.frames])
    }
    await writeFile(target, JSON.stringify({ ...facts, width: W, height: H, marks: out }))
  } else if (mode === 'still') {
    mkdirSync(target, { recursive: true })
    for (const x of rest) {
      const [name, k] = x.split(':'), began = Date.now()
      await take(name, Number(k), `${name}-${k}.jpg`)
      console.log(x, Date.now() - began, 'ms', JSON.stringify(await page.evaluate(([n, k]) => window.film.marks(n, k), [name, Number(k)])))
    }
  } else {
    const jobs = rest.flatMap(x => { const [name, range] = x.split(':'), [a, b] = range.split(/(?<=\d)-/).map(Number); return Array.from({ length: b - a + 1 }, (_, i) => [name, a + i]) })
    for (const name of new Set(jobs.map(j => j[0]))) mkdirSync(join(target, name), { recursive: true })
    const began = Date.now()
    let done = 0
    for (const [name, k] of jobs) {
      const file = `${name}/${String(k + 100).padStart(5, '0')}.jpg` // a loop's frames begin before 0
      if (existsSync(join(target, file))) continue
      await take(name, k, file)
      if (++done % 50 === 0) console.log(`${done} of ${jobs.length}, ${((Date.now() - began) / done).toFixed(0)} ms each`)
    }
    console.log(`${done} new of ${jobs.length}`)
  }
} finally {
  await browser.close()
  server.close()
}
