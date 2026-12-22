import { Kit } from 'app-kit'
import type { FieldView, PitView } from 'app-kit'
import { AnimationCurve, Keyboard, type ScrollViewRef, type ViewSpec } from 'nitro-ui-renderer'
import type { Brain } from '../brain/brain'
import { isBlank } from '../brain/store'
import type { App, Data, Mood, Stage, Tab } from '../brain/types'
import { buildingPaint } from '../brain/wants'
import { Motion, type CardViews } from './motion'
import { canLookAt, isFirstMaking, levelOf, type Play } from './play'
import { fromPoints } from '../theme'
import { clamp } from './spring'

/** What a screen that is up can be asked to do. */
export interface ScreenHandle {
  draft(code: string): void
  inspect(code: string): Promise<string[]>
  tell(data: Data): void
  /** Whether there is something to look at yet. */
  isUp(): boolean
}

export interface Notice {
  id: number
  kind: 'toast' | 'nudge'
  text: string
  word: string | null
  act: (() => void) | null
}

/** The way out of a tip that asks nothing. */
export const ONLY_WORD = 'Got it'

const key = (app: App, tab: Tab | string) => `${app.id} ${typeof tab === 'string' ? tab : tab.id}`
const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

/**
 * Everything that can be seen, and what happens when it is touched. The brain decides what the apps
 * are; this decides where they stand and says it back to the person.
 */
export class ElpisStage implements Stage {
  readonly motion = new Motion()
  brain!: Brain

  /** The first-minute page that is up, or -1. */
  hello = -1
  notice: Notice | null = null
  /** The first screens being made, or the last of that as it leaves. */
  play: Play | null = null
  pit: PitView | null = null
  showsIdeas = false
  mood: Mood = 'neutral'
  /** The app is behind another one or the phone is locked. */
  isAway = false
  /** Where the finger was when it picked something, so the next page can grow out of it. In real points. */
  picked: { app: string; x: number; y: number; width: number; height: number; bg: string; fg: string } | null = null

  field: FieldView | null = null
  scroll: ScrollViewRef | null = null
  newest: ViewSpec | null = null
  /** The words in the message field. */
  words = ''
  readonly cards = new Map<string, CardViews>()
  readonly screens = new Map<string, ScreenHandle>()

  private version = 0
  private readonly listeners = new Set<() => void>()
  private flash: Mood | null = null
  private flashTimer: ReturnType<typeof setTimeout> | undefined
  private noticeTimer: ReturnType<typeof setTimeout> | undefined
  private hasNews = false
  private nextId = 1
  private restTimer: ReturnType<typeof setTimeout> | undefined
  private playTimer: ReturnType<typeof setTimeout> | undefined
  /** How much of each screen has been written, in characters. */
  private readonly written = new Map<string, number>()

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  readonly getVersion = () => this.version

  private changed() {
    this.version++
    for (const listener of this.listeners) listener()
  }

  begin(brain: Brain) {
    this.brain = brain
    const motion = this.motion
    // Known before anything is drawn, so nothing moves even once.
    motion.reduces = Kit.reducesMotion
    motion.attach({
      cards: () => brain.me.apps.map(a => this.cardOf(a)),
      current: () => brain.me.cur,
      hasTalk: () => brain.cur().talk.length > 0,
      hasIdeas: () => this.showsIdeas,
      pin: top => {
        if (!this.scroll || !this.newest) return
        Kit.follow(this.scroll, this.newest, top, this.hasNews)
        this.hasNews = false
      },
    })
    const a = brain.cur(), blank = isBlank(a)
    if (!brain.me.greeted && brain.me.apps.length === 1 && blank) {
      this.hello = 0
      motion.hero.set(1)
    }
    motion.bar.set(blank ? 1 : 0)
    motion.tabs.set(blank ? 0 : 1)
    motion.which.set(brain.me.cur)
    this.glowFor()
    motion.glow.set(motion.glow.to)
    this.settleMood()
  }

  /** What was picked to start this app, while it still says so. */
  pickedFor(a: App) { return this.picked?.app === a.id ? this.picked : null }

  cardOf(a: App): CardViews {
    let c = this.cards.get(a.id)
    if (!c) this.cards.set(a.id, (c = { card: null, tabs: null, tabsClip: null, tabsInside: null, isBlank: true }))
    c.isBlank = isBlank(a)
    return c
  }

  setReduces(reduces: boolean) {
    this.motion.reduces = reduces
    this.changed()
  }

  setAway(isAway: boolean) {
    if (isAway === this.isAway) return
    this.isAway = isAway
    this.changed()
  }

  // Where things are.

  isOut() { return this.motion.isOut }

  open(v?: number) {
    this.dismiss()
    this.leaveOut(true)
    this.showsIdeas = true
    const m = this.motion
    m.go(m.tabs, 0)
    m.go(m.bar, 1, v)
    m.shrink(m.open)
    Kit.haptic('soft')
    this.settle()
    setTimeout(() => this.warmKeyboard(), 800)
  }

  private isWarm = false
  /**
   * The first keyboard holds everything up for a moment. That is best had while the field is there and nothing moves,
   * not when it is touched and never while an app is being used.
   */
  warmKeyboard() {
    if (this.isWarm || this.isAway || this.isPlaying || this.motion.isTyping || !(this.isOut() || isBlank(this.brain.cur()))) return
    this.isWarm = true
    Kit.warmKeyboard()
  }

  peek() {
    if (!this.isOut()) this.open()
    this.settleAt(this.motion.peek)
  }

  /** Rests the small app at one of its three sizes. */
  settleAt(size: number, v?: number) {
    this.motion.shrink(size, v)
    this.showsIdeas = size === this.motion.open
    this.settle()
  }

  full(v?: number) {
    const m = this.motion, blank = isBlank(this.brain.cur())
    this.leaveOut(false)
    this.showsIdeas = false
    m.grow(v)
    m.go(m.which, this.brain.me.cur)
    this.recast()
    m.go(m.bar, blank ? 1 : 0)
    m.go(m.tabs, blank || this.isPlaying ? 0 : 1)
    if (!blank) this.field?.blur()
    this.settle()
  }

  watchBuild() {
    // Someone who has gone to the chat, or to another app, stays there.
    if (!this.isOut()) this.full()
  }

  // The first screens being made.

  get isPlaying() { return !!this.play && !this.play.end }

  /** Starts or ends the play, whichever the state of things calls for. */
  private recast() {
    const a = this.brain.cur(), m = this.motion, now = this.play
    const isOn = isFirstMaking(a) && !this.isOut() && this.hello < 0
    if (isOn && (!now || now.end || now.app !== a)) {
      clearTimeout(this.playTimer)
      const picked = this.pickedFor(a), { bg, fg } = picked ?? buildingPaint(a.asked)
      this.play = { id: this.nextId++, app: a, bg, fg, from: picked, end: null, first: null, isHeld: false }
      this.field?.blur()
      if (m.hero.x < 0.01) m.cast.set(1)
      else m.go(m.cast, 1)
      m.go(m.hero, 1)
      m.go(m.tabs, 0)
    } else if (!isOn && now && !now.end) {
      const isDone = a === now.app && !this.isOut() && a.ui.tabs.some(t => t.code)
      now.end = isDone ? 'open' : 'drain'
      if (now.isHeld) this.putDown('home')
      m.rest()
      m.go(m.hero, this.hello < 0 ? 0 : 1)
      if (this.hello >= 0) m.go(m.cast, 0)
      // Long enough for the page to pour or fall away.
      this.playTimer = setTimeout(() => {
        this.play = null
        this.pit = null
        m.room.set(0)
        this.changed()
      }, isDone ? 950 : 620)
    } else if (isOn && now?.first && !a.ui.tabs.some(t => t.id === now.first && t.making)) {
      // The one it was holding didn't work, or the plan has dropped it. The next one takes its place.
      now.first = null
      if (now.isHeld) {
        now.isHeld = false
        this.putDown('gone')
        m.rest()
      }
    }
  }

  private putDown(to: 'home' | 'gone') {
    this.blink()
    this.motion.letGo(to)
  }

  /** Whether a screen being written is the one to show, small, while the first ones are made. The first with enough to look at is. */
  private isToShow(app: App, tab: Tab, code: string) {
    const now = this.play
    if (!now || now.end || now.app !== app || now.first || !canLookAt(code)) return
    now.first = tab.id
    this.brain.go(tab.id)
  }

  /** Something of a screen being written has been drawn. Persona holds the app up, and the rest of it is painted there. */
  painted(app: App, tab: Tab) {
    const now = this.play, m = this.motion
    if (!now || now.end || now.app !== app || now.isHeld || now.first !== tab.id || app.tab !== tab.id) return
    const [x, y, width, height] = this.pit?.placeOf(tab.id) ?? []
    now.isHeld = true
    this.asked = null
    this.blink()
    m.hold(height ? { x: x!, y: y!, width: width!, height } : null)
    m.rest()
    Kit.haptic('soft')
    this.react('happy', 1000)
    this.say(`${tab.name} is taking shape`)
  }

  /** How full a screen's ball is. */
  levelOf(app: App, tab: Tab) { return levelOf(tab, this.written.get(key(app, tab)) ?? 0) }

  /** The ball that was touched, whose screen is being told about. */
  asked: string | null = null
  /** They have found out that things can be thrown. */
  hasPlayed = false

  /** What is being told about jumps, and Persona looks at it. */
  point(id: string) {
    if (!this.isPlaying) return
    const [x, y, width] = this.pit?.placeOf(id) ?? []
    if (!width) return
    this.pit?.hop(id)
    this.held(x! + width / 2, y! - width / 2, true)
    clearTimeout(this.restTimer)
    this.restTimer = setTimeout(() => this.motion.rest(), 1500)
  }

  askAbout(id: string) {
    this.asked = id
    this.changed()
    const tab = this.play?.app.ui.tabs.find(t => t.id === id)
    if (tab && Kit.isAssisted) this.say(tab.doing || `Making ${tab.name}`)
  }

  /** A finger has hold of something. Persona keeps an eye on it. */
  held(x: number, y: number, isHeld: boolean) {
    if (!this.isPlaying) return
    this.motion.watch(fromPoints(x), fromPoints(y))
    if (isHeld) return
    clearTimeout(this.restTimer)
    this.restTimer = setTimeout(() => this.motion.rest(), 900)
    if (this.hasPlayed) return
    this.hasPlayed = true
    this.changed()
  }

  /** Something landed on Persona's head, or on the app it holds up. */
  bumped(force: number) {
    this.motion.dent(force)
    if (this.isPlaying && force > 0.45) this.react('surprised', 520)
  }

  focus(index: number, isShift = false) {
    const { which } = this.motion
    // The row closed up around the app being looked at, so nothing should seem to move.
    if (isShift) which.x += index - which.to
    this.motion.go(which, index)
    this.showsIdeas = this.isOut() && this.motion.size.to === this.motion.open
    this.hasNews = true
  }

  /** Under Reduce Motion nothing travels, so the whole stage fades from one state to the next. */
  private leaveOut(isOut: boolean) {
    if (this.motion.isOut !== isOut) this.blink()
    this.motion.isOut = isOut
  }

  private blink() {
    const root = this.motion.views.root
    if (!this.motion.reduces || !root) return
    root.opacity = 0
    root.animate(0.18, AnimationCurve.EaseOut, () => { root.opacity = 1 }).startAnimation()
  }

  /** After anything moved to a new state. */
  private settle() {
    this.recast()
    this.settleMood()
    this.changed()
    this.motion.wake()
  }

  // What it says.

  toast(text: string, action?: () => void, word = 'Undo') {
    this.show({ id: this.nextId++, kind: 'toast', text, word: action ? word : null, act: action ?? null })
    // VoiceOver and Switch Control take their time getting to a button, so one of those waits to be used or replaced.
    if (!action || !Kit.isAssisted) this.noticeTimer = setTimeout(() => this.dismiss(), 7000)
  }

  nudge(text: string, yes: string, apply: () => void) {
    if (this.hello >= 0 || this.isOut()) return false
    const app = this.brain.cur()
    const show = (tries: number) => {
      if (this.isOut() || this.notice?.kind === 'nudge' || app !== this.brain.cur()) return
      // Said over an empty screen it would be about nothing.
      const screen = app.tab === null ? undefined : this.screens.get(key(app, app.tab))
      if (tries && !screen?.isUp()) { setTimeout(() => show(tries - 1), 250); return }
      this.show({ id: this.nextId++, kind: 'nudge', text, word: yes, act: apply })
      Kit.haptic('light')
    }
    show(24)
    return true
  }

  private show(notice: Notice) {
    clearTimeout(this.noticeTimer)
    this.notice = notice
    this.settle()
    this.say(notice.word ? `${notice.text}. ${notice.word}` : notice.text)
  }

  isNudging() { return this.notice?.kind === 'nudge' }

  dismiss() {
    clearTimeout(this.noticeTimer)
    if (!this.notice) return
    this.notice = null
    this.settle()
  }

  say(text: string) { if (text) Kit.announce(text) }

  react(mood: Mood, ms = 1400) {
    this.flash = mood
    clearTimeout(this.flashTimer)
    this.flashTimer = setTimeout(() => {
      this.flash = null
      this.settleMood()
      this.changed()
    }, ms)
    if (mood === 'happy' && ms > 2000) Kit.haptic('success')
    this.settleMood()
    this.changed()
  }

  private settleMood() {
    this.mood = this.isPlaying ? this.flash ?? 'thinking'
      : this.brain.cur().job ? 'thinking'
      : this.flash ?? (this.isNudging() ? 'curious' : this.hello >= 0 ? 'happy' : this.motion.bar.to > 0.5 ? 'listening' : 'neutral')
  }

  /** The brain changed something. Runs before the change is drawn. */
  thought() {
    this.recast()
    this.settleMood()
    this.glowFor()
    this.hasNews = true
    this.motion.wake()
  }

  // The message field.

  giveBack(text: string) {
    if (this.words || !this.field) return false
    this.field.setText(text)
    this.type(text)
    return true
  }

  clearInput() {
    this.field?.setText('')
    this.type('')
  }

  type(text: string) {
    this.words = text
    this.glowFor()
    this.changed()
  }

  /** Persona's colour runs along the bar with the words, and fills it while it works. */
  private glowFor() {
    const n = this.words.trim().length
    const to = this.brain.cur().job ? 1 : n ? Math.min(0.86, 0.3 + n * 0.021) : 0.24
    if (to !== this.motion.glow.to) this.motion.go(this.motion.glow, to)
  }

  send() {
    const text = this.words.trim()
    if (!text) return
    this.field?.blur()
    this.picked = null
    Kit.haptic('light')
    void this.brain.ask(text)
  }

  // The screens.

  attach(app: App, tab: Tab, handle: ScreenHandle) {
    const k = key(app, tab)
    this.screens.set(k, handle)
    return () => { if (this.screens.get(k) === handle) this.screens.delete(k) }
  }

  draft(app: App, tab: Tab, code: string) {
    const k = key(app, tab), had = this.levelOf(app, tab)
    this.written.set(k, code.length)
    this.isToShow(app, tab, code)
    this.screens.get(k)?.draft(code)
    if (this.levelOf(app, tab) === had) return
    if (this.play?.app === app) this.pit?.fill(tab.id, this.levelOf(app, tab))
    for (const listener of this.filling) listener()
  }

  /** Hears whenever more of a screen has been written. */
  readonly filling = new Set<() => void>()

  async inspect(app: App, tab: Tab) {
    const code = tab.code
    if (!code) return []
    // The screen is put up by the update that follows the new code, so it may be a moment away.
    for (let i = 0; i < 40; i++) {
      const screen = this.screens.get(key(app, tab))
      if (screen) return screen.inspect(code)
      await wait(50)
    }
    return []
  }

  spread(app: App, except?: string) {
    for (const t of app.ui.tabs) if (t.id !== except) this.screens.get(key(app, t))?.tell(app.data)
  }

  // Fingers.

  tapFace() {
    const brain = this.brain
    if (this.isPlaying) {
      this.pit?.jolt()
      this.react('happy', 900)
      return
    }
    if (this.isOut()) this.full()
    else if (isBlank(brain.cur()) && brain.me.apps.length === 1 && !brain.cur().job) {
      if (this.motion.isTyping) { this.field?.blur(); return }
      this.react('happy')
      this.field?.focus()
    } else this.open()
  }

  /** A finger has started to pull the app up into the chat, or push it back down. Returns where from. */
  beginPull() {
    this.dismiss()
    const m = this.motion
    if (this.isOut()) {
      this.field?.blur()
      return { from: 1, size: m.size.x, rest: m.size.to }
    }
    m.isOut = true
    this.showsIdeas = true
    this.settle()
    return { from: 0, size: m.open, rest: m.open }
  }

  endPull(q: number, vy: number, { from, rest }: { from: number; rest: number }) {
    const v = -vy / 300
    if (q + v * 0.16 <= (from ? 0.66 : 0.34)) this.full(vy / 800)
    else {
      this.open(v)
      // Not pushed far enough, so the chat goes back to how much of it was showing.
      if (rest !== this.motion.open) this.settleAt(rest)
    }
  }

  /** The small app has been let go of: rest at the nearest size it was heading for. */
  drop(vy: number) {
    if (!this.isOut()) { this.full(); return }
    const { to, v } = this.motion.landing(vy), m = this.motion
    const stops = [...(this.brain.cur().talk.length ? [m.whole, m.peek, m.open] : [m.open]), 1]
    const best = stops.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a))
    if (best === 1) this.full(v)
    else this.settleAt(best, v)
  }

  dropSideways(from: number, vx: number) {
    if (!this.isOut()) { this.full(); return }
    const v = this.motion.slideSpeed(vx), start = Math.round(from)
    const to = Math.round(clamp(this.motion.which.x + v * 0.16, start - 1, start + 1))
    this.goTo(clamp(to, 0, this.brain.me.apps.length - 1), v)
  }

  goTo(index: number, v?: number) {
    if (index !== this.brain.me.cur) Kit.haptic('select')
    this.brain.focus(index)
    if (v !== undefined && !this.motion.reduces) this.motion.which.v = v
    this.settle()
  }

  /** A finger is on a screen: the face looks at it, then loses interest. */
  touched(x: number, y: number) {
    // Using the app is an answer to a tip that only wanted to be read.
    if (this.notice?.word === ONLY_WORD) this.dismiss()
    this.motion.watch(x, y)
    clearTimeout(this.restTimer)
    this.restTimer = setTimeout(() => this.motion.rest(), 1600)
  }

  // The first minute.

  /** The name being typed, and the button the page about it poured out of. */
  name = ''
  poured: { x: number; y: number; width: number; height: number } | null = null

  setName(name: string) {
    this.name = name
    this.react('listening', 900)
  }

  meet(name: string) {
    this.brain.greet(name)
    this.greet(-1)
  }

  greet(page: number) {
    this.hello = page
    if (page !== 1) Keyboard.dismiss()
    if (page < 0) {
      this.motion.go(this.motion.hero, 0)
      this.full()
    } else this.settle()
  }
}
