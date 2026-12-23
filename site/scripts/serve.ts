// The built site as Cloudflare Pages would serve it: _headers applied, clean URLs, the 404 page,
// and /api/waitlist answered by the real function with a list that lives only while this runs.
//   bun scripts/serve.ts [port] [built folder]
import { join, resolve } from 'node:path'
import { onRequest, onRequestPost } from '../functions/api/waitlist.js'
import { emptyWaitlist } from './d1.js'

const port = Number(process.argv[2] ?? 4321)
const root = resolve(process.argv[3] ?? join(import.meta.dir, '../dist'))

interface Rule { match: RegExp, unset: string[], set: [string, string][] }

function parse(text: string): Rule[] {
  const rules: Rule[] = []
  for (const line of text.split('\n')) {
    const words = line.trim()
    if (!words || words.startsWith('#')) continue
    if (!/^\s/.test(line)) {
      const source = words.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')
      rules.push({ match: new RegExp(`^${source}$`), unset: [], set: [] })
    } else if (words.startsWith('! ')) {
      rules.at(-1)!.unset.push(words.slice(2))
    } else {
      const colon = words.indexOf(':')
      rules.at(-1)!.set.push([words.slice(0, colon), words.slice(colon + 1).trim()])
    }
  }
  return rules
}

const rules = parse(await Bun.file(join(root, '_headers')).text())

/** The site's own address, where a header has it, is this server's here. */
const HOME = 'https://elpis.vestapowered.in'

function dress({ pathname, origin }: URL, response: Response): Response {
  const set = new Set<string>()
  for (const rule of rules) {
    if (!rule.match.test(pathname)) continue
    for (const name of rule.unset) response.headers.delete(name)
    for (const [name, text] of rule.set) {
      const value = text.replaceAll(HOME, origin)
      if (set.has(name.toLowerCase())) response.headers.append(name, value)
      else response.headers.set(name, value)
      set.add(name.toLowerCase())
    }
  }
  return response
}

const env = { WAITLIST: emptyWaitlist() }

async function file(path: string): Promise<Response> {
  if (path.endsWith('.html')) {
    return new Response(null, { status: 308, headers: { location: path.replace(/(index)?\.html$/, '') || '/' } })
  }
  const wanted = join(root, path.endsWith('/') ? `${path}index.html` : path)
  if (wanted.startsWith(`${root}/`) && path !== '/_headers') {
    for (const candidate of [wanted, `${wanted}.html`]) {
      const found = Bun.file(candidate)
      if (await found.exists()) return new Response(found)
    }
  }
  return new Response(Bun.file(join(root, '404.html')), { status: 404 })
}

Bun.serve({
  port,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url), path = decodeURIComponent(url.pathname)
    if (path === '/api/waitlist') {
      return request.method === 'POST' ? onRequestPost({ request, env }) : onRequest()
    }
    return dress(url, await file(path))
  },
})
console.log(`http://127.0.0.1:${port} serving ${root}`)
