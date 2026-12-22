import { isLost, plain, type Claude } from '../claude/claude'

/** How the app reaches Claude. */
export interface Line {
  /** Null when this phone hasn't been given a key. */
  claude: Claude | null
  /** The phone is locked, or the person is in another app. iOS cuts connections then. */
  isAway(): boolean
  /** How often they have left since the app started. A line that broke while they were away is often noticed after they are back. */
  leaves(): number
  /** Resolves once they are back. */
  back(signal: AbortSignal): Promise<void>
}

let line: Line = { claude: null, isAway: () => false, leaves: () => 0, back: async () => {} }
export function setLine(next: Line) { line = next }

/** Set for a build that talks to a recording instead, played by `tests/pretend.ts`. */
let server: string | null = process.env.NITRO_PUBLIC_ELPIS_SERVER?.replace(/\/+$/, '') || null
export function setServer(url: string | null) { server = url && url.replace(/\/+$/, '') }

interface Update { done?: unknown; error?: string; sofar?: unknown; more?: string; again?: true }

const CUT = 'The answer was cut off. Send it again.'
export const NO_KEY = 'I don’t have a Claude key on this phone yet, so I can’t think.'

/** The line broke while the person was away, before the whole answer arrived. The same request is worth making again. */
export class Dropped extends Error {}

/**
 * Asks for a plan or a screen: updates go to `more`, the answer is returned. A screen that is cut off is asked for
 * again, after an update that says `again`. A plan is not, since parts of it are already in the app: it throws `Dropped`.
 */
export async function call<T>(path: '/api/plan' | '/api/screen', body: unknown, signal: AbortSignal, more: (update: Update) => void = () => {}): Promise<T> {
  if (server) return post<T>(server, path, body, signal, more)
  if (!line.claude) throw new Error(NO_KEY)
  const run = path === '/api/plan' ? line.claude.plan : line.claude.screen
  for (let tries = 1; ; tries++) {
    const startedAway = line.isAway(), leaves = line.leaves()
    let hasBegun = false
    try {
      return await run(body, update => {
        hasBegun = true
        more(update as Update)
      }, signal) as T
    } catch (e) {
      signal.throwIfAborted()
      console.warn(e)
      const wasAway = startedAway || line.leaves() !== leaves
      const isWorthIt = isLost(e) && (wasAway || hasBegun) && tries < 3
      if (!isWorthIt) throw new Error(plain(e))
      await line.back(signal)
      signal.throwIfAborted()
      if (path === '/api/plan') throw new Dropped(plain(e))
      more({ again: true })
    }
  }
}

/** Posts to the server and reads its answer a line at a time. */
async function post<T>(server: string, path: string, body: unknown, signal: AbortSignal, more: (update: Update) => void): Promise<T> {
  let response
  try {
    // The server only answers its own origin, and nothing here sets one by itself.
    response = await fetch(server + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: server }, body: JSON.stringify(body), signal })
  } catch (e) {
    if (signal.aborted) throw e
    throw new Error('Elpis isn’t running on this Mac. Start it with bun tests/pretend.ts and send it again.')
  }
  if (!response.ok || !response.body) throw new Error('That didn’t work. Send it again.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let done: unknown
  for (;;) {
    let chunk
    try {
      chunk = await reader.read()
    } catch (e) {
      if (signal.aborted) throw e
      throw new Error(CUT)
    }
    signal.throwIfAborted()
    if (chunk.done) break
    buffer += decoder.decode(chunk.value, { stream: true })
    for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
      const update = JSON.parse(buffer.slice(0, end)) as Update
      buffer = buffer.slice(end + 1)
      if (update.error) throw new Error(update.error)
      if (update.done) done = update.done
      else more(update)
    }
  }
  if (!done) throw new Error(CUT)
  return done as T
}
