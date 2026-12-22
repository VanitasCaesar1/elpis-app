import type { Store } from '../brain/store'

/** Dollars this app may ever spend on Claude, and when to say how it is going. The owner set both. */
export const MOST = 50, TELL = 20
/** What making and testing Elpis cost before it kept count. */
const BEFORE = 5
/** The most one request has cost, and some. Set aside while it is being answered, so several at once can't go past the end. */
const ASIDE = 0.3
const KEY = 'elpis-spent'

/** There is nothing left to spend. */
export class Spent extends Error {
  constructor() { super(`Elpis has used the $${MOST} it was given, so it can’t ask Claude for more. Your apps still work.`) }
}

export interface Purse {
  readonly spent: number
  /** Call before a request, and what it returns once with what the request cost. Throws `Spent` when it could cost too much. */
  open(): (cost: number) => void
  /** What to tell the person now, once, when a good part of it is gone. */
  news(): string | null
}

export function createPurse(store: Store): Purse {
  const kept = JSON.parse(store.get(KEY) ?? 'null') as { spent: number; told: boolean } | null
  let spent = kept?.spent ?? BEFORE, told = kept?.told ?? false, waiting = 0
  const keep = () => {
    try {
      store.set(KEY, JSON.stringify({ spent, told }))
    } catch {}
  }
  return {
    get spent() { return spent },
    open() {
      if (spent + (waiting + 1) * ASIDE > MOST) throw new Spent()
      waiting++
      let isOpen = true
      return cost => {
        if (!isOpen) return
        isOpen = false
        waiting--
        spent += cost
        keep()
      }
    },
    news() {
      if (told || spent < TELL) return null
      told = true
      keep()
      return `Elpis has used $${Math.round(spent)} of its $${MOST} for Claude`
    },
  }
}
