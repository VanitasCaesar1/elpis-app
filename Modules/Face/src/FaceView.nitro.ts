import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/FaceView'

/**
 * Persona, drawn and moved natively. It breathes, blinks and settles by itself on the display's
 * own clock; the app only says where to look and how to feel.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridFaceView' } })
export declare class FaceView extends View {
  public constructor()
  /** Moves to an expression, like `neutral`, `happy`, `thinking` or `listening`. Unknown names are ignored. */
  feel(name: string): void
  /** Where to look, -1 to 1 each way. Right and down are positive. */
  look(x: number, y: number): void
  /** Leans the head sideways for as long as it's set, -1 to 1. For when the app carries it somewhere. */
  lean(x: number): void
  /**
   * How the figure sits in the view's bounds. `size` is the width of the figure's square in points,
   * centred across the view and `drop` points below its top. The bottom corners are cut to
   * `cornerRadius`; with `melts` the bottom-right one is square and the last third fades out to the right.
   */
  pose(size: number, drop: number, cornerRadius: number, melts: boolean): void
  /** Holds still: no breathing, blinking, floating or springs. For Reduce Motion. */
  setStill(isStill: boolean): void
}
