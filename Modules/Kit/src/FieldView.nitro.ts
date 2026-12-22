import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/FieldView'

/** One line of typing. */
@iOS({ language: 'swift', implementation: { className: 'HybridFieldView' } })
export declare class FieldView extends View {
  public constructor()
  readonly text: string
  /** Replaces the words without calling back. */
  setText(text: string): void
  focus(): void
  blur(): void
  readonly isFocused: boolean
  setOnChange(callback: ((text: string) => void) | undefined): void
  /** Called when the return key is pressed. The keyboard stays up. */
  setOnReturn(callback: (() => void) | undefined): void
  setOnFocus(callback: ((isFocused: boolean) => void) | undefined): void
  /** What VoiceOver calls it. */
  label: string
  placeholder: string
  size: number
  weight: number
  stretch: number
  tracking: number
  ink: number
  placeholderInk: number
  limit: number
  /** `send`, `next` or `done`. */
  returnKey: string
  /** A person's name: capitalised, never corrected, filled in from the person's own contact card. */
  isName: boolean
}
