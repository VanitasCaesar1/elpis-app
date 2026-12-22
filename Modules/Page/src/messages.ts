import type { Colours } from './document'

/** What a page can say. Anything else it sends is dropped. */
export type PageMessage =
  | { t: 'save'; data: Record<string, unknown> }
  /** It tried to save more than a message can carry. */
  | { t: 'full' }
  | { t: 'go'; id: string }
  | { t: 'did'; label: string }
  | { t: 'oops'; text: string }
  | { t: 'checked'; found: string[] }
  | { t: 'drawn' }
  | { t: 'touch'; x: number; y: number }

/** What the app can tell a page. */
export type HostMessage =
  | { t: 'data'; data: Record<string, unknown> }
  | { t: 'wear'; colours: Colours }
  | { t: 'seen'; on: boolean }
  | { t: 'draw'; html: string }
  | { t: 'check' }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Reads a message from a page, which may be anything at all, and keeps only the fields it should have. */
export function parseMessage(json: string): PageMessage | null {
  let m: unknown
  try {
    m = JSON.parse(json)
  } catch {
    return null
  }
  if (!isObject(m)) return null
  switch (m.t) {
    case 'save':
      return isObject(m.data) ? { t: 'save', data: m.data } : null
    case 'go':
      return typeof m.id === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(m.id) ? { t: 'go', id: m.id } : null
    case 'did':
      return typeof m.label === 'string' && m.label ? { t: 'did', label: m.label.slice(0, 80) } : null
    case 'oops':
      return typeof m.text === 'string' ? { t: 'oops', text: m.text.slice(0, 300) } : null
    case 'checked':
      return Array.isArray(m.found)
        ? { t: 'checked', found: m.found.filter((x): x is string => typeof x === 'string').slice(0, 8).map(x => x.slice(0, 200)) }
        : null
    case 'drawn':
    case 'full':
      return { t: m.t }
    case 'touch':
      return typeof m.x === 'number' && typeof m.y === 'number' && Number.isFinite(m.x) && Number.isFinite(m.y)
        ? { t: 'touch', x: m.x, y: m.y }
        : null
    default:
      return null
  }
}
