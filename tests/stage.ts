import { expect } from 'bun:test'
import type { Stage, App, Tab } from '../src/brain/types'

/** A Stage that only writes down what it was asked. */
export function pretendStage() {
  const calls: [string, ...unknown[]][] = []
  const note = (...call: [string, ...unknown[]]) => void calls.push(call)
  const stage = {
    calls,
    out: false,
    /** What is in the message field. */
    words: '',
    nudge_: null as null | { text: string; yes: string; apply: () => void },
    toast_: null as null | { text: string; action?: () => void; word?: string },
    /** What the next inspections find, one list each. */
    found: [] as string[][],
    of: (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
    isOut: () => stage.out,
    open: () => { stage.out = true; note('open') },
    peek: () => { stage.out = true; note('peek') },
    full: () => { stage.out = false; note('full') },
    watchBuild: () => { stage.out = true; note('watchBuild') },
    focus: (i: number, isShift?: boolean) => note('focus', i, isShift),
    toast: (text: string, action?: () => void, word?: string) => { stage.toast_ = { text, action, word }; note('toast', text, word) },
    nudge: (text: string, yes: string, apply: () => void) => { stage.nudge_ = { text, yes, apply }; note('nudge', text, yes); return true },
    isNudging: () => !!stage.nudge_,
    dismiss: () => { stage.nudge_ = null; stage.toast_ = null },
    react: (mood: string) => note('react', mood),
    say: (text: string) => note('say', text),
    giveBack: (text: string) => {
      if (stage.words) return false
      stage.words = text
      note('giveBack', text)
      return true
    },
    clearInput: () => { stage.words = ''; note('clearInput') },
    draft: (_: App, tab: Tab, code: string) => note('draft', tab.id, code.length),
    inspect: async (_: App, tab: Tab) => { note('inspect', tab.id); return stage.found.shift() ?? [] },
    spread: (_: App, except?: string) => note('spread', except),
  }
  return stage satisfies Stage
}

export async function until(ok: () => unknown, ms = 5000) {
  const end = Date.now() + ms
  while (!ok() && Date.now() < end) await Bun.sleep(5)
  expect(ok()).toBeTruthy()
}
