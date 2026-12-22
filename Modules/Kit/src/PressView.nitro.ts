import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/PressView'

/**
 * Anything a finger can press. It answers the moment the finger lands, lets go when the finger
 * slides off or starts to scroll, and VoiceOver knows it as a button.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridPressView' } })
export declare class PressView extends View {
  public constructor()
  setOnPress(callback: (() => void) | undefined): void
  /** Called as the finger lands and lets go, for something else that should answer along with it. */
  setOnDown(callback: ((isDown: boolean) => void) | undefined): void
  /** What VoiceOver reads. */
  label: string
  hint: string
  /** `button`, `tab` or `none`, when something inside it speaks for itself. */
  role: string
  isSelected: boolean
  isDisabled: boolean
  /** How far it shrinks under the finger. 1 stays the same size. */
  depth: number
  /** How far it slides to the right under the finger, in points. */
  slide: number
  /** The haptic played as it's pressed. Empty for none. */
  haptic: string
  /** Extra points around it that still count as a touch. */
  reach: number
}
