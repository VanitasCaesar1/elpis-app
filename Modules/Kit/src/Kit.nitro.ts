import { iOS, type HybridObject } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/Kit'

/** The few things Elpis needs from iOS that NitroUI doesn't offer yet. */
@iOS({ language: 'swift', implementation: { className: 'HybridKit' } })
export declare class Kit extends HybridObject {
  public constructor()
  /** Processor seconds used, seconds since the app was opened, and megabytes held. For measuring. */
  static vitals(): number[]
  /** Hands the shell its typeface: one variable font, as base64. Call before drawing any words. */
  static installFont(base64: string): void
  /** Plays a short haptic: `light`, `soft`, `rigid`, `select`, `success` or `warning`. */
  static haptic(kind: string): void
  /** Loads the keyboard before it is needed. The first one takes iOS a quarter of a second, in which nothing else moves. */
  static warmKeyboard(): void
  /** Which of the views beside it a view is drawn over, whatever their order. 0 is the usual. */
  static lift(view: View, level: number): void
  /** Whether the clock and the battery are dark. iOS guesses from what is behind them, and can guess wrong. */
  static setClock(isDark: boolean): void
  /** Lets a screen's sound play when the phone's ring switch is off, as people expect of a tuner or a timer. */
  static letSoundPlay(): void

  /**
   * Reads a secret from this phone's Keychain. One handed over as an environment variable of the same name when the
   * app was started is put there first. Empty if there is none.
   */
  static secret(name: string): string
  /** While something long is running: keeps the screen on, and asks iOS for a little time if the app is left. */
  static keepGoing(isBusy: boolean): void

  static readonly reducesMotion: boolean
  static setOnReducesMotion(callback: ((reduces: boolean) => void) | undefined): void

  /** VoiceOver or Switch Control is running, so nothing may go away on a timer. */
  static readonly isAssisted: boolean

  /** Reads a sentence aloud for VoiceOver. */
  static announce(text: string): void
  /** Tells VoiceOver the screen changed, and moves it to `view` when there is one. */
  static moveVoiceOver(view?: View): void
  /** Hides everything in a view from VoiceOver, for what sits behind something else. */
  static hush(view: View, isHushed: boolean): void

  /** The words in a text, also in languages that are written without spaces. */
  static wordsOf(text: string): string[]

  /** Makes buttons inside a scroll view answer at once, and lets a drag in it push the keyboard away. */
  static tame(scroll: View): void

  /**
   * Keeps a chat on its newest message. `top` is how much of the scroll view's upper end is covered.
   * A message taller than the room left is shown from its first line. Once a finger scrolls the chat
   * it stays where it was put, until `isNew` says there is something new to show.
   */
  static follow(scroll: View, newest: View, top: number, isNew: boolean): void
}
