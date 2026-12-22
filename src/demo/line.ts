import type { Claude } from '../claude/claude'
import { KEY, type Store } from '../brain/store'
import recordings from '../../tests/recordings.json'

/**
 * Plays four recorded apps back as if Claude were writing them, for measuring and filming. Only a build made with
 * `NITRO_PUBLIC_ELPIS_DEMO=bench` runs it; the bundler still packs the file (about 130 KB) into the others.
 */
type Recording = (typeof recordings)[number]
const EMPTY = { say: '', question: null, appName: null, look: null, theme: null, data: null, screens: [], order: null, remove: [], openApp: null, deleteApp: false, ideas: [] }

/** Seconds, as they are with the real thing. `writing` is characters a second. */
export const PACE = { question: 2, plan: 6, brief: 2.4, thinking: 9, writing: 460 }

const nap = (seconds: number, signal: AbortSignal) => new Promise<void>((done, fail) => {
  const timer = setTimeout(done, seconds * 1000)
  signal.addEventListener('abort', () => { clearTimeout(timer); fail(signal.reason ?? new Error('Stopped')) })
})

export function demoClaude(): Claude {
  return {
    async plan(b, send, signal) {
      const said = [...(b.talk ?? []).filter((m: any) => m.who === 'me').map((m: any) => m.text), b.message]
      const r = recordings.find(x => said.some(t => new RegExp(x.match, 'i').test(t))) ?? recordings[0]!
      const ask = r.ask[b.asked] as [string, string[]] | undefined
      if (ask) {
        await nap(PACE.question, signal)
        return { plan: { ...EMPTY, question: { text: ask[0], options: ask[1] } } }
      }
      await nap(PACE.plan * 0.5, signal)
      send({ begun: true })
      send({ sofar: { appName: r.name, screens: [] } })
      await nap(PACE.plan * 0.5, signal)
      const screens = r.tabs.map(({ code, ...t }) => ({ ...t, work: 'build' }))
      const whole = { ...EMPTY, say: r.say, appName: r.name, look: r.look, data: JSON.stringify(r.data), screens, ideas: ['Make it dark'] }
      for (let i = 1; i < screens.length; i++) {
        send({ sofar: { ...whole, screens: screens.slice(0, i), order: null } })
        await nap(PACE.brief, signal)
      }
      return { plan: whole }
    },
    async screen(b, send, signal) {
      const code = recordings.find(r => r.name === b.app.name)?.tabs.find(t => t.id === b.screen.id)?.code
      if (!code) throw new Error('Not recorded')
      await nap(PACE.thinking, signal)
      send({ begun: true })
      const piece = Math.round(PACE.writing * 0.16)
      for (let i = 0; i < code.length; i += piece) {
        send({ more: code.slice(i, i + piece) })
        await nap(0.16, signal)
      }
      return { code }
    },
  }
}

const appOf = (r: Recording, i: number) => ({
  id: `demo${i}`, ui: { name: r.name, look: r.look, theme: 'light', tabs: r.tabs.map(({ code, ...t }) => ({ ...t, code })) },
  data: r.data, talk: [{ who: 'me', text: r.name }, { who: 'ai', text: r.say }], past: [], ideas: ['Make it dark'], uses: [], opens: {}, said: {}, asked: 2,
})

/** Forgets everything when the app is closed. Starts with `count` apps already made. */
export function demoStore(count: number): Store {
  const kept = new Map<string, string>()
  if (count) {
    kept.set(KEY, JSON.stringify({ person: 'Sam', greeted: true, met: true, apps: recordings.slice(0, count).map(appOf), cur: 0 }))
  }
  return { get: key => kept.get(key), set: (key, value) => { kept.set(key, value) } }
}
