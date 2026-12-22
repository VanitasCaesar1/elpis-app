import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/LooseView'

/**
 * A box the app moves by hand, every frame. Layout decides where its children go but never where it
 * is, so a React update in the middle of a drag can't make it jump.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridLooseView' } })
export declare class LooseView extends View {
  public constructor()
  /**
   * Puts the box on screen in one call. `x` and `y` are where its top left corner ends up,
   * after `scale`. `width`, `height` and `radius` are from before it.
   */
  pose(x: number, y: number, width: number, height: number, scale: number, radius: number, opacity: number): void
  /** Casts a soft shadow. A box with a shadow doesn't clip, so put anything that must be clipped in a second one. */
  setShade(opacity: number, blur: number, y: number): void
  /** Fades the top edge out over this many points. */
  setFade(top: number): void
}
