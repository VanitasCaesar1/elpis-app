// The changes this page has ready, the words that ask for them, and undoing them. No screen is touched here.
import type { AppSpec } from './types.ts'

export type ChangeId = 'dark' | 'light' | 'first' | 'twinkle'

export interface Look { dark: boolean; order: string[] }
export interface State extends Look { past: Look[] }

export interface Change {
  id: ChangeId
  /** What is tapped, and what appears in the field. */
  words: string
  /** What is said once it has happened. */
  done: string
  look: Look
  /** The tab to open with it. */
  open?: string
}

export type Asked = { id: ChangeId; tab?: string } | { id: 'undo' } | null

/** The app keeps this many. */
const KEPT = 8

export const start = (app: AppSpec): State => ({ dark: false, order: [...app.order], past: [] })

const nameOf = (app: AppSpec, id: string) => app.tabs.find(t => t.id === id)?.name ?? id

/** What asking for `id` would do now, or null when there is nothing for it to do. `tab` picks which goes first. */
export function change(app: AppSpec, state: State, id: ChangeId, tab?: string): Change | null {
  const { dark, order } = state
  if (id === 'dark' || id === 'light') {
    const toDark = id === 'dark'
    if (toDark === dark) return null
    return { id, words: `Make it ${id}`, done: toDark ? 'It’s dark now' : 'It’s light now', look: { dark: toDark, order } }
  }
  if (id === 'first') {
    const moved = tab ?? order.at(-1)
    if (!moved || order[0] === moved) return null
    // The one it can add may be asked for by name before it is there.
    const isNew = !order.includes(moved)
    if (isNew && moved !== app.extra?.id) return null
    const name = nameOf(app, moved)
    return { id, words: `Put ${name} first`, done: `${name} is first now`, look: { dark, order: [moved, ...order.filter(x => x !== moved)] }, ...(isNew && { open: moved }) }
  }
  const extra = app.extra
  if (!extra || order.includes(extra.id)) return null
  const at = order.indexOf(extra.after) + 1 || order.length
  return {
    id, words: 'Add Twinkle Twinkle', done: `${nameOf(app, extra.id)} has its own tab`,
    look: { dark, order: order.toSpliced(at, 0, extra.id) }, open: extra.id,
  }
}

/** The changes to offer, three at most. */
export function offers(app: AppSpec, state: State): Change[] {
  const all: ChangeId[] = [state.dark ? 'light' : 'dark', 'first', 'twinkle']
  return all.flatMap(id => change(app, state, id) ?? [])
}

export const applied = (state: State, look: Look): State =>
  ({ ...look, past: [...state.past, { dark: state.dark, order: state.order }].slice(-KEPT) })

export function undone(state: State): State | null {
  const look = state.past.at(-1)
  return look ? { ...look, past: state.past.slice(0, -1) } : null
}

/** Without one tab, as another change that can be undone. */
export const lacking = (state: State, tab: string): State => applied(state, { dark: state.dark, order: state.order.filter(x => x !== tab) })

const LIGHT = /\b(light|lighter|bright|brighter)\b/, DARK = /\b(dark|darker|night)\b/
/** “Too dark” and “turn dark mode off” ask for light, and “not dark enough” doesn't. */
const against = (what: RegExp) => new RegExp(`\\b(less|too|no|not|off|don.?t make it)( the| so)? ${what.source}(?! enough)|${what.source}( mode)? off\\b`)
const NOT_LIGHT = against(LIGHT), NOT_DARK = against(DARK)

/** Which prepared change typed words are asking for. Null is anything else. */
export function read(app: AppSpec, words: string): Asked {
  const said = words.toLowerCase()
  const has = (pattern: RegExp) => pattern.test(said)
  if (has(/\bundo\b|\bput (it|that) back\b/)) return { id: 'undo' }
  if (has(/\b(first|front)\b/)) {
    const named = app.tabs.find(t => new RegExp(`\\b${t.name.toLowerCase()}\\b`).test(said))
    return named ? { id: 'first', tab: named.id } : { id: 'first' }
  }
  // Tune is also the name of a tab.
  if (app.extra && has(/\b(twinkle|songs?|an?(other)? tune|tunes)\b/)) return { id: 'twinkle' }
  if (has(LIGHT)) return { id: has(NOT_LIGHT) ? 'dark' : 'light' }
  if (has(DARK)) return { id: has(NOT_DARK) ? 'light' : 'dark' }
  return null
}
