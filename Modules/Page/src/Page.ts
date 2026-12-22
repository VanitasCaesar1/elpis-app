import { createElement, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { ARCHIVO, PLEX } from './fonts.generated'
import { parseMessage, type HostMessage, type PageMessage } from './messages'
import { PageView } from './PageView.nitro'

export { documentFor, type Colours, type PageDocument } from './document'
export { parseMessage, type HostMessage, type PageMessage } from './messages'

interface NativePageProps extends SharedViewProps {
  onMessage?: (message: PageMessage) => void
  onLoaded?: () => void
  onGone?: (why: string) => void
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    ElpisPage: { view: PageView; props: NativePageProps }
  }
}

const NativePage = registerView('ElpisPage', () => new PageView(), {
  ...viewPropsSetters,
  onMessage: (view, onMessage) => {
    view.setOnMessage(
      onMessage &&
        (json => {
          const message = parseMessage(json)
          if (message) onMessage(message)
        }),
    )
  },
  onLoaded: (view, onLoaded) => { view.setOnLoaded(onLoaded) },
  onGone: (view, onGone) => { view.setOnGone(onGone) },
})

export interface PageRef {
  /** Runs a document made by `documentFor`, replacing the last one. */
  load(html: string): void
  /** Sends the page a message. One sent before the page has loaded waits for it. */
  post(message: HostMessage): void
  /** Says whether its sound may play and whether it can be seen, so it can rest when neither. */
  setPresence(isInUse: boolean, isOnScreen: boolean): void
}

export interface PageProps extends NativePageProps {
  ref?: Ref<PageRef>
}

/** One screen Claude wrote, running where it can reach nothing but `onMessage`. */
export function Page({ ref, onMessage, ...props }: PageProps) {
  const view = useRef<PageView>(null)
  useImperativeHandle(ref, () => ({
    load: html => { view.current?.load(html) },
    post: message => { view.current?.post(JSON.stringify(message)) },
    setPresence: (isInUse, isOnScreen) => { view.current?.setPresence(isInUse, isOnScreen) },
  }), [])
  const isUp = useRef(false)
  useLayoutEffect(() => {
    const page = view.current
    isUp.current = true
    return () => {
      isUp.current = false
      // Fast Refresh takes effects down and puts them straight back, which mustn't close the page.
      void Promise.resolve().then(() => { if (!isUp.current) page?.close() })
    }
  }, [])
  // Going somewhere and saying something was done take a finger on the glass, which only the app can vouch for.
  const heard = onMessage && ((message: PageMessage) => {
    if ((message.t === 'go' || message.t === 'did') && !((view.current?.secondsSinceTouch ?? Infinity) <= 1.5)) return
    onMessage(message)
  })
  return createElement(NativePage, { ...props, onMessage: heard, ref: view })
}

/** Gets WebKit going before the first page asks for it. */
export const warmUp = () => { PageView.warm() }

let installed = false

/** Gives pages their two typefaces. Call before the first `load`. */
export function installFonts() {
  if (installed) return
  installed = true
  PageView.setFont('archivo', ARCHIVO)
  PageView.setFont('plex', PLEX)
}
