import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/BallView'

/** One of the pit's balls by itself, as big as the view: a screen that is still being made. */
@iOS({ language: 'swift', implementation: { className: 'HybridBallView' } })
export declare class BallView extends View {
  public constructor()
  /** Its icon as a JSON list of shapes in a box of `width` by `height`. */
  setIcon(json: string, width: number, height: number): void
  /** 0xRRGGBBAA */
  colour: number
  /** 0 to 1. It rises there by itself. */
  level: number
  isStill: boolean
}
