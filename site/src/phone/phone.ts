// One of the recorded apps, running: the phone's screen as the app draws it, at 390 by 844 CSS px.
import './phone.css'
import APPS from './apps.json'
import { applied, change, offers, read, start, undone, lacking, type ChangeId, type State } from './changes.ts'
import { HER, placeDock, placeTabs } from './dock.ts'
import { Face } from './face.ts'
import { project, type Quad } from './homography.ts'
import { isOn } from './isOn.ts'
import { Screens, type Change } from './screens.ts'
import { animator, Spring } from './spring.ts'
import { STATUS } from './status.ts'
import { TabBar } from './tabbar.ts'
import type { AppId, AppSpec } from './types.ts'

export type { AppId } from './types.ts'
export type PhoneEvent = 'change' | 'tab' | 'ask'
/** How an app is set out before anyone sees it: the open tab, and anything in its data that is not as it started. A tab that asking added can be undone when `undo` names the one that was open before. */
export interface Pose { tab: string; data?: Record<string, unknown>; undo?: string }

/** How long she thinks before a change happens. */
const THINKS = 700
const PREPARED: ChangeId[] = ['dark', 'light', 'first', 'twinkle']
const ONLY = 'On this website, I can only make these changes.'

const MARKUP = `${STATUS}
<i class="ph-corner" style="left:0;top:0"></i><i class="ph-corner" style="left:390px;top:0"></i>
<i class="ph-corner" style="left:390px;top:844px"></i><i class="ph-corner" style="left:0;top:844px"></i>
<div class="ph-catch" hidden></div>
<div class="ph-tabs"></div>
<div class="ph-dock"><div class="ph-warm-clip"><div class="ph-warm"></div></div></div>
<button type="button" class="ph-face" aria-label="Ask for a change" aria-expanded="false"><span class="ph-her" style="width:${HER.width}px;height:${HER.height}px;transform-origin:50% ${HER.above}px"></span></button>
<form class="ph-ask">
<input class="ph-field" aria-label="Message" placeholder="Change anything" maxlength="120" autocomplete="off" enterkeyhint="send">
<button class="ph-send" type="submit" aria-label="Send" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
</form>
<div class="ph-offer"><p class="ph-line" aria-live="polite"></p><div class="ph-ideas" role="group" aria-label="Changes ready to make"></div></div>
<div class="ph-toast"><span role="status"></span><button type="button">Undo</button></div>`

export class Phone {
  readonly el = document.createElement('div')
  private readonly app: AppSpec
  private readonly screens: Screens
  private readonly bar: TabBar
  private readonly face: Face
  private state: State
  private tab: string
  /** Where they were before a change opened another tab. */
  private before: string[] = []
  private awake = false
  private isAsking = false
  private isThinking = false
  /** What was asked for beside the phone while she was at something else. */
  private due: (() => void) | null = null
  private readonly walk = new Spring(0, 0.62)
  private readonly tabs = new Spring(1, 0.26)
  private readonly glow = new Spring(0.24, 0.55)
  private readonly move = animator([this.walk, this.tabs, this.glow], () => this.place())
  private readonly listeners: Record<PhoneEvent, ((detail: string) => void)[]> = { change: [], tab: [], ask: [] }
  private lookTimer = 0
  private moodTimer = 0
  private toastTimer = 0
  private thinkTimer = 0

  constructor(host: HTMLElement, app: AppId) {
    this.app = APPS[app]
    this.state = start(this.app)
    this.tab = this.state.order[0]!
    this.screens = new Screens(app, this.app, this.tab, message => {
      if (message.t === 'go') this.open(message.id)
      else if (message.t === 'touch') this.follow(message.x, message.y)
    })

    this.el.className = 'ph'
    this.el.inert = true
    this.el.setAttribute('role', 'group')
    this.el.setAttribute('aria-label', this.app.name)
    this.el.innerHTML = MARKUP
    this.el.prepend(this.screens.el)
    this.bar = new TabBar(this.one('.ph-tabs'), {
      tabs: this.state.order.map(id => this.app.tabs.find(t => t.id === id)!),
      at: this.tab,
      onOpen: id => this.open(id),
    })
    this.face = new Face(this.one('.ph-her'))
    this.listen()
    this.tint()
    this.place()
    host.append(this.el)
  }

  get isAwake() { return this.awake }
  /** Whether the open screen has come in. */
  get isReady() { return this.screens.isReady }
  /** The tab the app starts on. */
  get first() { return this.app.order[0]! }

  /** Loads the open screen without letting it be touched or heard. */
  preload() { this.screens.load() }

  wake() {
    if (this.awake) return
    this.awake = true
    this.el.inert = false
    this.screens.load()
    this.screens.see(true)
    this.face.wake()
  }

  sleep() {
    if (!this.awake) return
    this.awake = false
    this.el.inert = true
    this.screens.see(false)
    this.face.rest()
    this.face.sleep()
  }

  lookAt(clientX: number, clientY: number) { this.face.lookAt(clientX, clientY) }

  /** For whoever came here with the keyboard: what is on the phone comes next. */
  focus() {
    this.el.tabIndex = -1
    this.el.focus({ preventScroll: true })
  }

  /** Her eyes go back to wandering. */
  rest() { this.face.rest() }

  /** Whether a tab is in the bar. */
  has(tab: string) { return this.state.order.includes(tab) }

  /** Sets the app out while nobody is looking: nothing is said. The tab may be the one that asking adds. */
  pose({ tab, data, undo }: Pose) {
    // What was asked for at the last place isn't for this one.
    clearTimeout(this.thinkTimer)
    this.isThinking = false
    this.due = null
    this.hideToast()
    this.closeBar()
    const { extra, order } = this.app, { dark } = this.state
    const at = order.indexOf(extra?.after ?? '') + 1
    this.state = { dark, order: tab === extra?.id ? order.toSpliced(at, 0, tab) : [...order], past: undo ? [{ dark, order: [...order] }] : [] }
    this.before = undo ? [undo] : []
    if (data) this.screens.set(data)
    this.wear(tab)
    this.emit('change', 'pose')
  }

  open(tab: string) {
    const to = this.state.order.indexOf(tab)
    if (to < 0 || tab === this.tab) return
    const way = to > this.state.order.indexOf(this.tab) ? 1 : -1
    this.tab = tab
    this.bar.open(tab)
    this.screens.show(tab, way)
    this.tint()
    this.emit('tab', tab)
  }

  /** Changes some of the app's data, as if it had been done on its screens. */
  set(change: Change) { this.screens.set(change) }

  /** One of the prepared changes: 'dark', 'light', 'first' or 'twinkle'. Or 'undo', for the last one. `isTold` is false when whoever asks says so themselves. */
  ask(id: string, isTold = true) {
    if (this.isThinking) { this.due = () => this.ask(id, isTold); return }
    const prepared = PREPARED.find(x => x === id)
    if (prepared) this.make(prepared, undefined, isTold)
    else if (id === 'undo') {
      this.closeBar()
      this.undo(isTold)
    }
  }

  /** Takes a tab that was added out again, and leaves whatever else was changed as it is. */
  without(tab: string, isTold = true) {
    if (this.isThinking) { this.due = () => this.without(tab, isTold); return }
    if (!this.has(tab)) return
    this.closeBar()
    this.state = lacking(this.state, tab)
    this.before.push(this.tab)
    this.wear(this.tab === tab ? this.before.findLast(t => this.has(t)) : this.tab)
    if (isTold) this.toast('Put back as it was', false)
    else this.hideToast()
    this.emit('change', 'undo')
  }

  on(event: PhoneEvent, fn: (detail: string) => void) { this.listeners[event].push(fn) }

  private make(id: ChangeId, tab?: string, isTold = true) {
    if (this.isThinking) return
    const next = change(this.app, this.state, id, tab)
    if (!next) {
      if (this.isAsking) this.say(id === 'dark' || id === 'light' ? `It’s already ${id}.` : 'That’s done already.')
      return
    }
    this.emit('ask', id)
    this.think(next.words, () => {
      this.before.push(this.tab)
      this.state = applied(this.state, next.look)
      this.wear(next.open)
      if (isTold) this.toast(next.done, true)
      this.emit('change', id)
    })
  }

  private undo(isTold = true) {
    const last = undone(this.state)
    if (!last) return
    this.state = last
    this.wear(this.before.pop())
    if (isTold) this.toast('Put back as it was', false)
    else this.hideToast()
    this.emit('change', 'undo')
  }

  /** The words are in the field, she takes a moment, and the bar closes on what changes. */
  private think(words: string, then: () => void) {
    this.openBar(false)
    this.isThinking = true
    this.type(words)
    this.offer(false)
    this.glowTo(1)
    this.feel('thinking')
    this.thinkTimer = window.setTimeout(() => {
      this.isThinking = false
      this.closeBar()
      then()
      this.feel('happy', 1400)
      const { due } = this
      this.due = null
      due?.()
    }, THINKS)
  }

  /** Makes everything on the phone match the state. */
  private wear(open = this.tab) {
    const { order, dark } = this.state
    for (const id of order) this.bar.add(this.app.tabs.find(t => t.id === id)!)
    this.screens.wear(dark)
    this.bar.order(order)
    this.open(order.includes(open) ? open : order[0]!)
    this.tint()
  }

  /** `isTyping` is for whoever is about to. */
  private openBar(isTyping: boolean) {
    this.hideToast()
    if (!this.isAsking) {
      this.isAsking = true
      this.walk.setPace(0.62)
      this.walk.to = 1
      this.tabs.to = 0
      this.place()
      this.move()
      this.el.classList.add('ph-asking')
      this.one('.ph-catch').hidden = false
      this.one('.ph-face').setAttribute('aria-expanded', 'true')
      this.say('')
      this.offer(true)
      this.feel('listening')
    }
    if (isTyping) this.one('.ph-field').focus({ preventScroll: true })
  }

  private closeBar() {
    if (!this.isAsking) return
    this.isAsking = false
    const had = this.el.contains(document.activeElement)
    this.walk.setPace(0.43)
    this.walk.to = 0
    this.tabs.to = 1
    this.glowTo(0.24)
    this.el.classList.remove('ph-asking')
    this.one('.ph-catch').hidden = true
    this.one('.ph-face').setAttribute('aria-expanded', 'false')
    const field = this.one<HTMLInputElement>('.ph-field')
    field.value = ''
    this.one<HTMLButtonElement>('.ph-send').disabled = true
    this.say('')
    this.offer(false)
    this.feel('neutral')
    if (had) this.one('.ph-face').focus({ preventScroll: true })
  }

  private offer(isOffered: boolean) {
    const box = this.one('.ph-ideas')
    this.one('.ph-offer').classList.toggle('ph-shown', isOffered)
    if (!isOffered) return
    box.replaceChildren(...offers(this.app, this.state).map((c, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = c.words
      button.style.setProperty('--i', String(i))
      button.addEventListener('click', () => this.make(c.id))
      return button
    }))
  }

  private send() {
    const field = this.one<HTMLInputElement>('.ph-field')
    const words = field.value.trim()
    if (!words || this.isThinking) return
    const asked = read(this.app, words)
    if (asked && asked.id !== 'undo') {
      this.make(asked.id, asked.tab)
      if (!this.isThinking) this.type('')
      return
    }
    if (asked && this.state.past.length) {
      this.think(words, () => this.undo())
      return
    }
    this.type('')
    this.say(asked ? 'There’s nothing to undo yet.' : ONLY)
    this.offer(true)
    this.feel('curious', 1600)
  }

  private type(words: string) {
    this.one<HTMLInputElement>('.ph-field').value = words
    const n = words.trim().length
    this.one<HTMLButtonElement>('.ph-send').disabled = !n
    this.glowTo(n ? Math.min(0.86, 0.3 + n * 0.021) : 0.24)
  }

  private say(line: string) { this.one('.ph-line').textContent = line }

  private toast(text: string, canUndo: boolean) {
    const toast = this.one('.ph-toast')
    toast.querySelector('span')!.textContent = text
    toast.querySelector('button')!.hidden = !canUndo
    toast.classList.add('ph-shown')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      // Never taken from under someone who is on it.
      if (isOn(toast)) this.toast(text, canUndo)
      else this.hideToast()
    }, canUndo ? 7000 : 2500)
  }

  private hideToast() {
    clearTimeout(this.toastTimer)
    const toast = this.one('.ph-toast')
    if (toast.contains(document.activeElement)) this.one('.ph-face').focus({ preventScroll: true })
    toast.classList.remove('ph-shown')
  }

  private feel(mood: 'neutral' | 'listening' | 'thinking' | 'happy' | 'curious', forMs?: number) {
    clearTimeout(this.moodTimer)
    this.face.feel(mood)
    if (forMs) this.moodTimer = window.setTimeout(() => this.face.feel(this.isAsking ? 'listening' : 'neutral'), forMs)
  }

  /** A finger on a screen, in the screen's own points: she looks at where that is in the window. */
  private follow(x: number, y: number) {
    const corners = [...this.el.querySelectorAll('.ph-corner')].map(c => c.getBoundingClientRect()) as unknown as Quad
    const at = project(corners, x / 390, y / 844)
    this.face.lookAt(at.x, at.y)
    clearTimeout(this.lookTimer)
    this.lookTimer = window.setTimeout(() => this.face.rest(), 1600)
  }

  private listen() {
    this.one('.ph-face').addEventListener('click', e => {
      if (this.isThinking) return
      if (this.isAsking) this.closeBar()
      else {
        // With a finger, the keyboard would cover what there is to tap.
        this.openBar((e as MouseEvent).detail === 0 || matchMedia('(pointer: fine)').matches)
        this.emit('ask', '')
      }
    })
    this.one('.ph-catch').addEventListener('click', () => { if (!this.isThinking) this.closeBar() })
    this.one('.ph-field').addEventListener('input', () => this.type(this.one<HTMLInputElement>('.ph-field').value))
    this.one('.ph-ask').addEventListener('submit', e => {
      e.preventDefault()
      this.send()
    })
    this.one('.ph-toast button').addEventListener('click', () => {
      this.hideToast()
      this.undo()
    })
    this.el.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !this.isAsking || this.isThinking) return
      e.preventDefault()
      e.stopPropagation()
      this.closeBar()
      this.one('.ph-face').focus({ preventScroll: true })
    })
    // Focus must not scroll what is laid out by hand.
    this.el.addEventListener('scroll', () => { this.el.scrollTop = this.el.scrollLeft = 0 })
  }

  private glowTo(to: number) {
    this.glow.to = to
    this.move()
  }

  private place() {
    placeDock({
      dock: this.one('.ph-dock'), warm: this.one('.ph-warm'), face: this.one('.ph-face'),
      her: this.one('.ph-her'), ask: this.one('.ph-ask'),
    }, this.walk.x, this.glow.x, this.isAsking)
    placeTabs(this.one('.ph-tabs'), this.tabs.x)
  }

  private tint() { this.el.style.color = this.screens.ink }

  private one<T extends HTMLElement = HTMLElement>(selector: string) { return this.el.querySelector<T>(selector)! }

  private emit(event: PhoneEvent, detail: string) {
    for (const fn of this.listeners[event]) fn(detail)
  }
}
