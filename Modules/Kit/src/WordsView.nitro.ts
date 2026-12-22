import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/WordsView'

/** Text in Elpis's own variable typeface, with the spacing and even line breaks big words need. */
@iOS({ language: 'swift', implementation: { className: 'HybridWordsView' } })
export declare class WordsView extends View {
  public constructor()
  text: string
  size: number
  /** 100 to 900. */
  weight: number
  /** 62, narrowest, to 125. */
  stretch: number
  /** Space between letters, as a share of the size. */
  tracking: number
  /** Height of a line, as a share of the size. */
  leading: number
  /** 0xRRGGBBAA */
  ink: number
  align: string
  /** The most lines to show before cutting off with an ellipsis. 0 for no limit. */
  lines: number
  /** Breaks lines so they come out about equally long. */
  isBalanced: boolean
  /** Digits all the same width, for numbers that change. */
  isTabular: boolean
  /** Grows with the text size chosen in Settings, up to this many times. 1 keeps its size. */
  growth: number
  /** Shrinks to fit rather than break a long word, down to this share of the size. */
  shrink: number
  /** Whether VoiceOver reads it. Off for words that a button around it already says. */
  isSpoken: boolean
  isHeading: boolean
}
