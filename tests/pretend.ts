/**
 * A stand-in for the Elpis server that plays back recorded answers, so the app can be tried without
 * spending money. `bun tests/pretend.ts`, with PORT and ELPIS_SPEED (2 is twice as fast).
 *
 * Words in a message steer it: "dark", "light", "bigger" (an edit), "a tune" (another tab for the
 * guitar), "delete this app", "please fail", "please break", "please hang", "please miss" (an edit that never
 * applies) and "please miss once" (one that applies on the retry).
 */
import recordings from './recordings.json'

interface Recorded {
  id: string
  name: string
  icon?: string
  light: object
  dark: object
  brief?: string
  doing?: string
  code: string
}

const EMPTY = { say: '', question: null, appName: null, look: null, theme: null, data: null, screens: [], order: null, remove: [], openApp: null, deleteApp: false, ideas: [] }
const BROKEN = "<style></style><main><h1>Broken</h1></main><script>throw new Error('broken on purpose')</script>"
const HANGING = BROKEN.replace("throw new Error('broken on purpose')", 'setTimeout(() => { for (;;); }, 4000)').replaceAll('Broken', 'Hanging')
const MARKS = /please (fail|break|hang|miss once|miss)/i

type Send = (line: object) => void

const sleeper = (speed: () => number, signal: AbortSignal) => (ms: number) =>
  new Promise<void>((done, stop) => {
    if (signal.aborted) return stop(signal.reason)
    const timer = setTimeout(done, ms / speed())
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      stop(signal.reason)
    })
  })

const work = ({ code, ...tab }: Recorded, kind: string, mark: string) => ({ ...tab, work: kind, brief: mark ? `${tab.brief} ${mark}` : tab.brief })

async function plan(body: any, send: Send, wait: (ms: number) => Promise<void>) {
  const message = String(body.message)
  const mark = MARKS.exec(message)?.[0] ?? ''
  const said = [...(body.talk ?? []).filter((m: any) => m.who === 'me').map((m: any) => m.text), message]
  const found = recordings.find((r) => said.some((t) => new RegExp(r.match, 'i').test(t)))
  await wait(900)
  if (body.app.screens.length) {
    const first = body.app.screens[0]
    const made = recordings.find((r) => r.name === body.app.name)
    const extra = made && 'more' in made ? made.more : undefined
    if (/delete this app/i.test(message)) return { plan: { ...EMPTY, say: 'Deleting it.', deleteApp: true } }
    if (/\bdark\b|night/i.test(message)) return { plan: { ...EMPTY, say: 'It’s dark now.', theme: 'dark', ideas: ['Make it light'] } }
    if (/\blight\b|bright/i.test(message)) return { plan: { ...EMPTY, say: 'The lights are back on.', theme: 'light', ideas: ['Make it dark'] } }
    if (extra && /twinkle|tune|song/i.test(message) && !body.app.screens.some((s: any) => s.id === extra.tab.id))
      return { plan: { ...EMPTY, say: extra.say, screens: [work(extra.tab, 'build', mark)], order: extra.order, ideas: ['Make it dark'] } }
    if (mark || /bigger|\[noticed\]/i.test(message)) {
      const { code, ...tab } = made?.tabs.find((t) => t.id === first.id) ?? (first as Recorded)
      return { plan: { ...EMPTY, say: 'Done. It’s bigger now.', screens: [{ ...tab, work: 'edit', doing: 'Making it bigger', brief: `Make the heading bigger. ${mark}`.trim() }] } }
    }
    return { plan: { ...EMPTY, say: 'This is a recording, so I can only do what’s on the buttons here.', ideas: ['Make it dark'] } }
  }
  const r = found ?? (mark ? recordings[0]! : undefined)
  if (!r) return { plan: null, say: 'This is a recording of four real apps. Pick one of these, or run the live one to ask for anything.' }
  const question = r.ask[body.asked] as [string, string[]] | undefined
  if (question && !mark) return { plan: { ...EMPTY, question: { text: question[0], options: question[1] } } }
  const screens = r.tabs.map((t) => work(t, 'build', mark))
  const whole = { ...EMPTY, say: r.say, appName: r.name, look: r.look, data: JSON.stringify(r.data), screens, ideas: 'more' in r ? ['Add Twinkle Twinkle', 'Make it dark'] : ['Make it dark'] }
  for (let i = 1; i < screens.length; i++) {
    send({ sofar: { ...whole, screens: screens.slice(0, i) } })
    await wait(900)
  }
  return { plan: whole }
}

async function screen(body: any, send: Send, wait: (ms: number) => Promise<void>) {
  const { id, code: current } = body.screen
  const brief = String(body.brief)
  const made = recordings.find((r) => r.name === body.app.name)
  const all: Recorded[] = made ? [...made.tabs, ...('more' in made && made.more ? [made.more.tab] : [])] : []
  const at = all.findIndex((t) => t.id === id)
  await wait(1500 + Math.min(2, Math.max(0, at)) * 900)
  if (/please fail/i.test(brief)) throw new Error('That didn’t work. Send it again.')
  if (current) {
    if (/please break/i.test(brief)) return { code: BROKEN }
    if (/please hang/i.test(brief)) return { code: HANGING }
    const retried = /could not be applied/.test(brief)
    if (/please miss/i.test(brief) && !(retried && /please miss once/i.test(brief))) return { code: '<edit><find>not in this screen</find><replace>x</replace></edit>' }
    return { code: '<edit><find></style></find><replace>h1{font-size:64px}</style></replace></edit>' }
  }
  const code = /please break/i.test(brief) ? BROKEN : all[at]?.code
  if (!code) throw new Error('That didn’t work. Send it again.')
  for (let i = 0; i < code.length; i += 1400) {
    send({ more: code.slice(i, i + 1400) })
    await wait(70)
  }
  return { code }
}

export function start(options: { port?: number; speed?: number } = {}) {
  const asked: { path: string; body: any }[] = []
  const settings = { speed: options.speed ?? 1 }
  const server = Bun.serve({
    port: options.port ?? 4870,
    hostname: '127.0.0.1',
    idleTimeout: 255,
    async fetch(req) {
      const url = new URL(req.url)
      const host = req.headers.get('host') ?? ''
      if (host !== `127.0.0.1:${server.port}` && host !== `localhost:${server.port}`) return new Response('Wrong host', { status: 403 })
      if (req.method !== 'POST') return new Response('Not found', { status: 404 })
      if (req.headers.get('origin') !== `http://${host}` || !req.headers.get('content-type')?.startsWith('application/json')) return new Response('Not allowed', { status: 403 })
      const raw = await req.text()
      if (raw.length > 600_000) return new Response('Too big', { status: 413 })
      let body: any
      try {
        body = JSON.parse(raw)
      } catch {
        return new Response('Not JSON', { status: 400 })
      }
      const run = url.pathname === '/api/plan' ? plan : url.pathname === '/api/screen' ? screen : null
      if (!run) return new Response('Not found', { status: 404 })
      asked.push({ path: url.pathname, body })
      const encoder = new TextEncoder()
      const wait = sleeper(() => settings.speed, req.signal)
      return new Response(new ReadableStream({
        async start(c) {
          const send: Send = (line) => {
            try {
              c.enqueue(encoder.encode(JSON.stringify(line) + '\n'))
            } catch {}
          }
          try {
            send({ done: await run(body, send, wait) })
          } catch (e) {
            if (!req.signal.aborted) send({ error: (e as Error).message })
          }
          try {
            c.close()
          } catch {}
        },
      }), { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } })
    },
  })
  return { url: `http://127.0.0.1:${server.port}`, asked, settings, stop: () => server.stop(true) }
}

if (import.meta.main) {
  const { url } = start({ port: Number(process.env.PORT ?? 4870), speed: Number(process.env.ELPIS_SPEED ?? 1) || 1 })
  console.log(`Pretend Elpis is at ${url}`)
}
