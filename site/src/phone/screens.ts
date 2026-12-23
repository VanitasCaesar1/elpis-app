// The app's screens, each in its own sandboxed frame, and everything said between them and the phone.
import { parseMessage, type HostMessage, type PageMessage } from '../../../Modules/Page/src/messages.ts'
import { reducesMotion } from './spring.ts'
import type { AppId, AppSpec, TabSpec } from './types.ts'

/** What to change in an app's data, or how to work that out from what is in it. */
export type Change = Record<string, unknown> | ((now: Record<string, unknown>) => Record<string, unknown>)

interface Screen {
  tab: TabSpec
  box: HTMLDivElement
  frame: HTMLIFrameElement
  isReady: boolean
}

/** The most a screen may save, as the message it arrives in. */
const MOST = 100_000
/** A screen that hasn't come in after this many ms is asked for again, and then after twice as long. */
const PATIENCE = 6000
/** Online the address without the end is the real one, and the other a detour. */
const END = import.meta.env.DEV ? '.html' : ''

export class Screens {
  readonly el = document.createElement('div')
  private readonly screens = new Map<string, Screen>()
  private current: string
  private isDark = false
  private isSeen = false
  private isLoading = false
  /** What the visitor has made of the data. It lives here and nowhere else. */
  private data: Record<string, unknown> | null = null

  constructor(
    private readonly id: AppId,
    private readonly app: AppSpec,
    first: string,
    heard: (message: PageMessage) => void,
  ) {
    this.current = first
    this.el.className = 'ph-screens'
    addEventListener('message', e => {
      const from = [...this.screens.values()].find(s => s.frame.contentWindow === e.source)
      if (!from || typeof e.data !== 'string' || e.data.length > MOST) return
      const message = parseMessage(e.data)
      if (!message) return
      if (message.t === 'drawn') this.greet(from)
      else if (message.t === 'save') this.keep(message.data, from)
      else if (from.tab.id === this.current && this.isSeen) heard(message)
    })
    // What a screen plays stops when the visitor looks at another tab.
    document.addEventListener('visibilitychange', () => this.see(this.isSeen))
  }

  private get colours() {
    const tab = this.app.tabs.find(t => t.id === this.current)!
    return this.isDark ? tab.dark : tab.light
  }

  /** The open screen's ink, for what is drawn over it. */
  get ink() { return this.colours.fg }

  get isReady() { return this.screens.get(this.current)?.isReady ?? false }

  /** From now on the open screen is kept loaded. */
  load() {
    this.isLoading = true
    this.put(this.current)
  }

  see(isSeen: boolean) {
    this.isSeen = isSeen
    for (const s of this.screens.values()) this.post(s, { t: 'seen', on: this.shows(s) })
  }

  private shows(screen: Screen) { return this.isSeen && !document.hidden && screen.tab.id === this.current }

  wear(isDark: boolean) {
    this.isDark = isDark
    for (const s of this.screens.values()) {
      const colours = isDark ? s.tab.dark : s.tab.light
      s.box.style.backgroundColor = colours.bg
      this.post(s, { t: 'wear', colours: { ...colours, dark: isDark } })
    }
  }

  /** `way` is 1 when the new tab is to the right of the old one, -1 when to the left. */
  show(id: string, way: number) {
    const was = this.screens.get(this.current)
    this.current = id
    if (!this.isLoading) return
    const now = this.put(id)
    for (const s of this.screens.values()) {
      for (const a of s.box.getAnimations()) a.cancel()
      s.box.classList.toggle('ph-off', s !== now && s !== was)
      s.box.classList.toggle('ph-top', s === now)
      s.box.inert = s !== now
    }
    this.see(this.isSeen)
    if (!was || was === now) return
    const travel = reducesMotion() ? 0 : way * 10
    now.box.animate(
      { opacity: [0, 1], transform: [`translateX(${travel}px)`, 'translateX(0)'] },
      { duration: 200, easing: 'cubic-bezier(0,0,.3,1)' },
    ).onfinish = () => was.box.classList.add('ph-off')
  }

  private put(id: string) {
    const had = this.screens.get(id)
    if (had) return had
    const tab = this.app.tabs.find(t => t.id === id)!
    const box = document.createElement('div')
    box.className = id === this.current ? 'ph-screen ph-top' : 'ph-screen'
    box.style.backgroundColor = (this.isDark ? tab.dark : tab.light).bg
    const frame = document.createElement('iframe')
    // A form may be sent, or its screen would never hear of it. It has nowhere to go: see /live/* in public/_headers.
    frame.setAttribute('sandbox', 'allow-scripts allow-forms')
    frame.title = `${this.app.name}, ${tab.name}`
    const screen: Screen = { tab, box, frame, isReady: false }
    this.fetch(screen, PATIENCE)
    box.append(frame)
    this.el.append(box)
    this.screens.set(id, screen)
    return screen
  }

  private fetch(screen: Screen, patience: number) {
    screen.frame.src = `/live/${this.id}/${screen.tab.id}${END}`
    setTimeout(() => { if (!screen.isReady) this.fetch(screen, patience * 2) }, patience)
  }

  /** It says so itself when it is there: a frame that couldn't load anything says it has loaded all the same. */
  private greet(screen: Screen) {
    screen.isReady = true
    screen.box.classList.add('ph-ready')
    if (this.isDark) this.post(screen, { t: 'wear', colours: { ...screen.tab.dark, dark: true } })
    if (this.data) this.post(screen, { t: 'data', data: this.data })
    this.post(screen, { t: 'seen', on: this.shows(screen) })
  }

  /** Changes some of the data from outside. */
  set(change: Change) {
    const now = this.data ?? this.app.data
    this.data = { ...now, ...(typeof change === 'function' ? change(now) : change) }
    for (const s of this.screens.values()) this.post(s, { t: 'data', data: this.data })
  }

  private keep(data: Record<string, unknown>, from: Screen) {
    this.data = data
    for (const s of this.screens.values()) if (s !== from) this.post(s, { t: 'data', data })
  }

  private post(screen: Screen, message: HostMessage) {
    // The frame's origin is opaque, so there is no origin to name.
    if (screen.isReady) screen.frame.contentWindow?.postMessage(JSON.stringify(message), '*')
  }
}
