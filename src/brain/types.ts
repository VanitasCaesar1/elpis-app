/** `#RRGGBB` strings. */
export interface Colours { bg: string; fg: string; accent: string }

/** One screen of an app, and its tab. */
export interface Tab {
  id: string
  name: string
  /** The inside of a 32 by 30 SVG, as Claude drew it. */
  icon?: string
  light: Colours
  dark: Colours
  brief?: string
  /** The screen itself: a style, markup and a script. Missing until it has been written. */
  code?: string
  /** What Claude says it's doing while it writes this one. */
  doing?: string
  /** Being written or changed now. */
  making?: boolean
  /** Written, and being tidied after it was measured. */
  fixing?: boolean
  failed?: boolean
  stopped?: boolean
  /** It died or stopped answering. It stays closed until the person asks for it. */
  froze?: boolean
  /** Being written again, and the code it still has is the code that froze. */
  hadFrozen?: boolean
  anew?: boolean
  told?: boolean
}

/** The only thing Claude changes and Undo restores. What the person did lives in `App.data`. */
export interface Ui { name: string; look: string; theme: 'light' | 'dark'; tabs: Tab[] }

export interface Message {
  who: 'me' | 'ai'
  text: string
  /** What it's doing right now, shown in place of the text. */
  live?: string | null
  /** What changed, which Undo takes back. */
  label?: string | null
  undone?: boolean
  /** Said while it was busy; goes next. */
  queued?: boolean
}

export interface Question { text: string; options: string[] }
export type Data = Record<string, unknown>

export interface App {
  id: string
  ui: Ui
  data: Data
  talk: Message[]
  past: { label: string; before: Ui }[]
  uses: { what: string; screen: string; at: string }[]
  /** How often each tab was opened by hand. */
  opens: Record<string, number>
  ideas: string[]
  said: Record<string, number>
  asked: number
  ask: Question | null
  want: string | null
  sorry: string | null
  /** Their words that could not be put back in the field when they were due. They go back next time it is empty. */
  unsent?: string | null
  /** The tab showing. */
  tab: string | null
  job: AbortController | null
  pending: Pending | null
}

export interface Pending {
  before: Ui
  first: boolean
  text: string
  tapped: boolean
  ask: Question | null
  want: string | null
  asked: number
  talk: number
}

export interface Me {
  person: string
  greeted: boolean
  met: boolean
  apps: App[]
  cur: number
  /** The app deleted last and where it was, so it can be brought back. */
  gone?: { i: number; app: App } | null
}

/** Persona's moods the app asks for by name. */
export type Mood = 'neutral' | 'happy' | 'surprised' | 'sad' | 'annoyed' | 'sleepy' | 'curious' | 'thinking' | 'listening' | 'speaking'

/** What the brain asks of everything that can be seen. The tests give it a pretend one. */
export interface Stage {
  /** Zoomed out, with the chat showing. */
  isOut(): boolean
  /** Zoom out to the chat. */
  open(): void
  /** Zoom out far enough to read the newest answer. */
  peek(): void
  /** Back to full size. */
  full(): void
  /** Zoom out to watch the first screens being written. */
  watchBuild(): void
  /** Bring this app to the middle. `isShift` when it is there already and only its place in the row changed. */
  focus(index: number, isShift?: boolean): void
  /** Shows a short message with one thing to press. A new one takes the last one's place. */
  toast(text: string, action?: () => void, word?: string): void
  /** Asks something once. Returns false when it isn't a good moment, and nothing is shown. */
  nudge(text: string, yes: string, apply: () => void): boolean
  /** Whether a nudge is up. */
  isNudging(): boolean
  /** Puts away a toast or nudge. */
  dismiss(): void
  react(mood: Mood, ms?: number): void
  /** Says it aloud for people who can't see the change. */
  say(text: string): void
  /** Puts words in the message field, but never over words already there. Returns whether it did. */
  giveBack(text: string): boolean
  clearInput(): void
  /** The code so far of a screen that is still being written. */
  draft(app: App, tab: Tab, code: string): void
  /** Runs a finished screen and says what is wrong with it. Empty when nothing is, or it can't tell. */
  inspect(app: App, tab: Tab): Promise<string[]>
  /** Tells an app's running screens that its data changed. `except` already knows. */
  spread(app: App, except?: string): void
}
