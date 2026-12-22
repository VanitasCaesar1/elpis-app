import { createEngine } from './engine.js'
import { createSite } from './site.js'
import { setGL } from './tex.js'

const q = new URLSearchParams(location.search), W = Number(q.get('w') ?? 1280), H = Number(q.get('h') ?? Math.round(W / 2))
const canvas = document.querySelector('#view')
canvas.width = W; canvas.height = H
async function start() {
  await Promise.all(['540 80px Archivo', '800 200px Archivo', '660 12px Archivo'].map(f => document.fonts.load(f)))
  const engine = createEngine(canvas, W, H)
  setGL(engine.gl)
  const film = await createSite(engine), samples = q.has('n') ? Number(q.get('n')) : undefined, share = Number(q.get('k') ?? 1)
  window.film = {
    facts: { list: film.list, seam: film.seam, fps: film.fps, signs: film.signs },
    marks: film.marks,
    /** One frame, by its segment's name and its number in it. */
    async shoot(name, k) {
      const { world, t } = film.shot(name, k)
      await world.prepare()
      engine.render(world, t, 0, { fps: film.fps, samples: samples ?? Math.max(4, Math.round(world.samples * share)) })
    },
    async send(name, type = 'image/jpeg', quality = 0.95) {
      const blob = await new Promise(done => canvas.toBlob(done, type, quality))
      await fetch(`/put/${name}`, { method: 'POST', body: blob })
    },
  }
}
start().catch(e => { window.failed = String(e?.stack ?? e); console.error(e) })
