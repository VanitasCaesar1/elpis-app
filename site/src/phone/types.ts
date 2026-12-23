export type AppId = 'guitar' | 'run' | 'spanish' | 'plants'

export interface Colours { bg: string; fg: string; accent: string }

export interface TabSpec {
  id: string
  name: string
  /** The inside of a 32 by 30 SVG, made safe by `scripts/screens.ts`. */
  icon: string
  light: Colours
  dark: Colours
}

export interface AppSpec {
  name: string
  data: Record<string, unknown>
  /** The tabs the app starts with, in order. */
  order: string[]
  /** A recorded tab that asking adds, after the tab named. */
  extra: { id: string; after: string } | null
  tabs: TabSpec[]
}
