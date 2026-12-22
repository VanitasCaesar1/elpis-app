import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/PitView'

/**
 * Where things fall, pile up on Persona and can be thrown about while an app is being made. iOS does the
 * physics. Sizes and places are in points; words and balls are known by the name they were put in with.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridPitView' } })
export declare class PitView extends View {
  public constructor()
  /** Where the figure stands: the middle and top of its square, and how wide that is. Things land on it. */
  stand(x: number, top: number, size: number): void
  /**
   * The figure holds something this big up, so things fall down either side of it. The words burst, and the balls
   * shrink to `ball` so they fit past. A `width` of 0 puts it down again.
   */
  hold(x: number, y: number, width: number, height: number, ball: number): void
  /** Drops a word on a block of colour. */
  word(id: string, text: string, size: number, colour: number, ink: number): void
  /**
   * Puts in a ball for a screen, out of one of the words if there is one left, which goes. `icon` is a JSON list
   * of shapes in a box of `width` by `height`.
   */
  ball(id: string, label: string, icon: string, width: number, height: number, size: number, colour: number): void
  /** How full a ball is, 0 to 1. It rises there by itself, and hops when it is full. */
  fill(id: string, level: number): void
  /** Where a ball is now: its left, top, width and height. Empty when there is no such ball. */
  placeOf(id: string): number[]
  /** Bursts a ball or a word. */
  burst(id: string): void
  /** Flies a ball to a place, shrinking to `size`, where it goes. */
  send(id: string, x: number, y: number, size: number): void
  /** Makes one thing jump. */
  hop(id: string): void
  /** Makes everything jump. */
  jolt(): void
  /** Takes the floor away. */
  empty(): void
  /** Nothing falls or rolls: the balls stand in a row. For Reduce Motion. */
  isStill: boolean
  /** The app is behind something else, so nothing needs to move. */
  isPaused: boolean
  setOnTap(callback: ((id: string) => void) | undefined): void
  /** A finger holds something, here. Called once more, with `isHeld` false, when it lets go. */
  setOnHold(callback: ((x: number, y: number, isHeld: boolean) => void) | undefined): void
  /** Something fell on the figure's head, or on what it holds up, this hard: 0 to 1. */
  setOnBump(callback: ((force: number) => void) | undefined): void
}
