import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/PageView'

/**
 * One screen Claude wrote, running on its own. It has no network, no storage, no camera or
 * microphone and no way to leave its page: the only door is a message to the app and one back.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridPageView' } })
export declare class PageView extends View {
  public constructor()
  /** Keeps a font every page can use, as `name.woff2`. Call once per font, before any `load`. */
  static setFont(name: string, base64: string): void
  /** Starts WebKit's processes ahead of the first page, which otherwise waits a second or two for them. */
  static warm(): void
  /** Runs a whole HTML document, replacing the last one. */
  load(html: string): void
  /** Sends the page one message, as JSON. Messages sent before it has loaded wait for it. */
  post(json: string): void
  /** Stops the page for good: no more sound, timers or callbacks. Later calls do nothing. */
  close(): void
  /**
   * `isInUse` false suspends its sound. `isOnScreen` false for more than 4 seconds takes it out of
   * the view tree so its process can rest; messages posted then wait for it. Both start true.
   */
  setPresence(isInUse: boolean, isOnScreen: boolean): void
  /** How long since a finger was on the page. 0 while VoiceOver or Switch Control is running. */
  readonly secondsSinceTouch: number
  /** Called with each message the page sends, as JSON. */
  setOnMessage(callback: ((json: string) => void) | undefined): void
  /** Called each time a document has loaded and its first frame can be shown. */
  setOnLoaded(callback: (() => void) | undefined): void
  /** Called once when the page can't go on: its process died, or it stopped answering. */
  setOnGone(callback: ((why: string) => void) | undefined): void
}
