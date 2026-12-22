import type { App, Tab } from '../brain/types'

/** The first screens of an app being made, while the person watches and plays. Ends the moment there is a screen to use. */
export interface Play {
  id: number
  app: App
  bg: string
  fg: string
  /** What was tapped to start it, which the page pours out of. */
  from: { x: number; y: number; width: number; height: number } | null
  /** `open` when it ends in an app, `drain` when it ends in a question, a stop or a failure. */
  end: 'open' | 'drain' | null
  /** The first screen that had enough of it written to be looked at, and whether Persona is holding it up yet. */
  first: string | null
  isHeld: boolean
}

/** Whether a draft has enough in it to look at. Before the style is whole there is only unstyled text. */
export const canLookAt = (code: string) => {
  const at = code.indexOf('</style>')
  return at >= 0 && code.length - at > 360
}

/** Whether this app is at the point where there is something to wait for and nothing to use. */
export const isFirstMaking = (a: App) => !!a.job && !!a.pending?.first && !a.ui.tabs.some(t => t.code)

/** Words that say nothing by themselves. */
const DULL = new Set(('a an the and or but so if of to in on at by for from with without as is are am be been it its this that these those i im ive me my we our you your '
  + 'he she they them their do does dont did not no can cant could would should will just make made making build want need like please app have has had get some any about').split(' '))

/** Everything that isn't part of a word. A point, comma, colon or slash is part of a number when it is inside one. */
const BETWEEN = /[^\p{L}\p{N}\p{M}\u200c\u200d'’&+#%$€£.,:/-]+|(?<!\p{N})[.,:/]+|[.,:/]+(?!\p{N})/gu
/** Thai, Lao, Burmese, Khmer, Japanese and Chinese are written without spaces between the words. */
const UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/

/** What they have said so far, as blocks to drop. The newest is always among them. */
export function blocksOf(a: App, split = (text: string) => [text], most = 9): { id: string; text: string; said: number }[] {
  const said = a.talk.filter(m => m.who === 'me' && !m.queued)
  const all = said.flatMap((m, i) => {
    const words = m.text.replace(BETWEEN, ' ').trim().split(' ').flatMap(w => UNSPACED.test(w) ? split(w) : [w]).filter(w => /[\p{L}\p{N}]/u.test(w))
    // Long things to say keep the words that say most.
    const telling = words.filter(w => !DULL.has(w.toLowerCase().replace(/[’']/g, '')))
    const kept = words.length > 4 && telling.length ? telling : words
    return kept.slice(0, 6).map((text, k) => ({ id: `${i} ${k}`, text, said: i }))
  })
  return all.slice(-most)
}

/** How long a screen usually is, in characters. Most are between 8,500 and 16,000. */
const USUAL = 12_000

/** How full a screen's ball is, from how much of it has been written. Only a finished one is full. */
export function levelOf(tab: Tab, written: number) {
  if (tab.code) return 1
  if (written <= 0) return 0.05
  const p = written / USUAL
  return p < 1 ? 0.07 + 0.81 * p : 0.88 + 0.08 * (1 - Math.exp(-(p - 1) * 2))
}
