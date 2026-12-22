import type { App, Colours, Me, Tab } from './types'

/** Where things are kept. A Map does for tests; `set` throws when there is no room. */
export interface Store {
  get(key: string): string | undefined
  set(key: string, value: string): void
}

export const KEY = 'elpis-1'
/** Which app and tabs were open. */
const VIEW = 'elpis-view'
export const BLANK: Colours = { bg: '#FFFFFF', fg: '#17131F', accent: '#17131F' }

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

export const newApp = (): App => ({
  id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
  ui: { name: '', look: '', theme: 'light', tabs: [] },
  data: {}, talk: [], past: [], uses: [], opens: {}, ideas: [], said: {}, asked: 0,
  ask: null, want: null, sorry: null, tab: null, job: null, pending: null,
})

export const newMe = (): Me => ({ person: '', greeted: false, met: false, apps: [newApp()], cur: 0 })

export const tabOf = (a: App, id: string | null): Tab | undefined => a.ui.tabs.find((t) => t.id === id)
export const isBlank = (a: App) => !a.ui.tabs.length
export const coloursOf = (a: App, t?: Tab): Colours & { dark: boolean } => {
  const dark = a.ui.theme === 'dark'
  return t ? { ...(dark ? t.dark : t.light), dark } : { ...BLANK, dark: false }
}

/** Ends the making of a screen that has nothing new to show. Code that froze goes back to being shut away. */
export function unmake(t: Tab) {
  t.making = t.fixing = false
  if (t.hadFrozen) t.froze = true
  t.hadFrozen = false
}

/** Everything they said that nothing has come of yet, for when the app is closed before it does. */
function unheard(a: App) {
  const w = a.pending
  const isLost = w && !w.tapped && !(w.first && a.ui.tabs.some((t) => t.code))
  return [a.unsent, isLost ? w.text : '', ...a.talk.filter((m) => m.queued).map((m) => m.text)].filter(Boolean).join('. ') || undefined
}

/** Puts an app back in a whole state when making something was cut short, by Stop or by closing the app. */
export function settleStop(a: App) {
  const w = a.pending
  a.pending = null
  if (!w) return
  if (w.first && a.ui.tabs.some((t) => t.code)) {
    for (const t of a.ui.tabs) if (!t.code) t.failed = t.stopped = true
  } else {
    a.ui = w.before
    a.ask = w.ask
    a.asked = w.asked
    if (w.first) {
      a.want = w.want
      a.data = {}
      a.talk = a.talk.slice(0, w.talk)
    }
  }
  for (const t of a.ui.tabs) {
    if (t.making) t.making = false
    if (t.fixing) t.fixing = false
  }
}

/** Undo copies never change, and there can be a megabyte of them, so each is only written out once. */
const copies = new WeakMap<object, string>()
function textOf(copy: object) {
  let text = copies.get(copy)
  if (text === undefined) copies.set(copy, (text = JSON.stringify(copy)))
  return text
}

/** The state everything is drawn from. Change it in place, then call `changed`. */
export function createState(store: Store, onFull: () => void = () => {}) {
  let version = 0
  let written: string | null = null
  let timer: number | undefined
  let dirty = false
  let full = false
  const listeners = new Set<() => void>()

  const state = {
    me: newMe(),
    cur: (): App => state.me.apps[state.me.cur]!,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    version: () => version,
    changed() {
      version++
      state.keep()
      for (const listener of listeners) listener()
    },
    /** Saves a moment from now, so a burst of changes is written once. */
    keep() {
      dirty = true
      timer ??= setTimeout(state.flush, 250) as unknown as number
    },
    flush() {
      clearTimeout(timer)
      timer = undefined
      if (!dirty) return
      dirty = false
      const me = state.me
      try {
        store.set(VIEW, JSON.stringify({ app: state.cur().id, tabs: Object.fromEntries(me.apps.map((a) => [a.id, a.tab])) }))
      } catch {}
      // When room runs out, what Undo can reach is given up first.
      const apps = me.apps.map((a) => JSON.stringify({
        ...a,
        tab: undefined,
        job: undefined,
        past: undefined,
        unsent: unheard(a),
        talk: a.talk.slice(-40).filter((m) => m.text && !m.queued).map(({ who, text, label, undone }) => ({ who, text, label, undone })),
      }).slice(0, -1))
      const rest = JSON.stringify({ ...me, cur: undefined, apps: undefined }).slice(0, -1)
      const lean = (n: number) => `${rest},"apps":[${apps.map((text, i) => `${text},"past":[${n ? me.apps[i]!.past.slice(-n).map(textOf).join() : ''}]}`).join()}]}`
      const whole = lean(8)
      if (whole === written) return
      for (const n of [8, 2, 0]) {
        try {
          const text = n === 8 ? whole : lean(n)
          store.set(KEY, text)
          written = n === 8 ? text : null
          full = false
          return
        } catch {}
      }
      if (!full) {
        full = true
        onFull()
      }
    },
    recall() {
      try {
        const raw = store.get(KEY)
        if (!raw) return
        const saved = JSON.parse(raw) as Me
        if (!saved?.apps?.length) return
        const view = (JSON.parse(store.get(VIEW) ?? 'null') ?? {}) as { app?: string; tabs?: Record<string, string> }
        written = raw
        saved.cur = Math.max(0, saved.apps.findIndex((a) => a.id === view.app))
        for (const a of saved.apps) {
          a.tab = view.tabs?.[a.id] ?? null
          a.job = null
          // Their words are back in the field, and this says why nothing came of them.
          if (a.pending && !a.pending.first) a.talk.push({ who: 'ai', text: 'Stopped. Nothing changed.' })
          settleStop(a)
          a.ask = isBlank(a) ? a.ask : null
          if (!a.ask) a.want = isBlank(a) ? null : a.want
          for (const t of a.ui.tabs) {
            if (!t.making) continue
            unmake(t)
            if (!t.code) t.failed = true
          }
          if (!tabOf(a, a.tab)) a.tab = a.ui.tabs[0]?.id ?? null
        }
        state.me = saved
      } catch (e) {
        console.warn(e)
      }
    },
  }
  return state
}
