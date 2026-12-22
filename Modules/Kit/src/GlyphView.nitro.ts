import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/GlyphView'

/** A small drawing made of plain shapes. */
@iOS({ language: 'swift', implementation: { className: 'HybridGlyphView' } })
export declare class GlyphView extends View {
  public constructor()
  /** Draws a JSON list of shapes made for a box of this size, fitted to the view and centred. */
  setShapes(json: string, width: number, height: number): void
}
