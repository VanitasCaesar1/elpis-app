// The app's tab bar: tabcn's sliding capsule, ported from `app/src/ui/TabBar.tsx`. 288 by 66 CSS px.
import './tabbar.css'
import { animator, reducesMotion, Spring } from './spring.ts'
import type { TabSpec } from './types.ts'

export type Tab = Pick<TabSpec, 'id' | 'name' | 'icon'>

export interface TabBarOptions {
  tabs: Tab[]
  /** The id of the open tab. */
  at: string
  /** A person chose a tab. Not called for `open()`. */
  onOpen: (id: string) => void
}

const INSIDE = 278

export class TabBar {
  readonly el = document.createElement('div')
  private readonly glide = document.createElement('div')
  private readonly buttons = new Map<string, HTMLButtonElement>()
  private ids: string[] = []
  private at: string
  private readonly left = new Spring(0, 0.4)
  private readonly right = new Spring(0, 0.4)
  private readonly move = animator([this.left, this.right], () => this.draw())
  private readonly onOpen: (id: string) => void

  constructor(host: HTMLElement, { tabs, at, onOpen }: TabBarOptions) {
    this.at = at
    this.onOpen = onOpen
    this.el.className = 'tb'
    this.el.setAttribute('role', 'tablist')
    this.el.setAttribute('aria-label', 'Screens')
    this.glide.className = 'tb-glide'
    this.el.append(this.glide)
    for (const tab of tabs) this.make(tab)
    this.el.addEventListener('keydown', e => this.key(e))
    host.append(this.el)
    this.lay()
    this.select()
    this.place(true)
  }

  open(id: string) {
    if (id === this.at || !this.ids.includes(id)) return
    this.at = id
    this.select()
    this.place(false)
  }

  /** Puts the tabs in this order. Any not named leave the bar. */
  order(ids: string[]) {
    const was = new Map(this.ids.map((id, i) => [id, this.x(i, this.ids.length)]))
    const focused = this.el.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
    for (const id of this.ids) {
      if (ids.includes(id)) continue
      this.buttons.get(id)?.remove()
      this.buttons.delete(id)
    }
    this.ids = ids.filter(id => this.buttons.has(id))
    this.lay()
    focused?.focus({ preventScroll: true })
    if (!reducesMotion()) {
      this.ids.forEach((id, i) => {
        const from = was.get(id), to = this.x(i, this.ids.length)
        if (from === undefined || from === to) return
        this.buttons.get(id)?.animate(
          { transform: [`translateX(${from}px)`, `translateX(${to}px)`] },
          { duration: 440, easing: 'cubic-bezier(.22,1,.36,1)' },
        )
      })
    }
    this.select()
    this.place(false)
  }

  /** A new tab drops in at the end. Say where it belongs with `order()`. */
  add(tab: Tab) {
    if (this.buttons.has(tab.id)) return
    const button = this.make(tab)
    this.lay()
    this.select()
    this.place(false)
    if (reducesMotion()) return
    button.firstElementChild?.animate(
      { transform: ['translateY(-26px) scale(.6)', 'none'], opacity: [0, 1] },
      { duration: 460, easing: 'cubic-bezier(.34,1.4,.5,1)' },
    )
  }

  private make(tab: Tab) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'tb-tab'
    button.setAttribute('role', 'tab')
    button.dataset['id'] = tab.id
    button.innerHTML = `<span class="tb-in"><svg viewBox="0 0 32 30" aria-hidden="true">${tab.icon}</svg><span class="tb-name"></span></span>`
    button.querySelector('.tb-name')!.textContent = tab.name
    button.addEventListener('click', () => this.choose(tab.id))
    this.buttons.set(tab.id, button)
    this.ids.push(tab.id)
    return button
  }

  private choose(id: string) {
    this.open(id)
    this.onOpen(id)
  }

  private key(e: KeyboardEvent) {
    const i = this.ids.indexOf(this.at), n = this.ids.length
    const to = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const id = this.ids[to]!
    this.choose(id)
    this.buttons.get(id)?.focus({ preventScroll: true })
  }

  private x(index: number, count: number) { return (INSIDE / count) * index }

  /** The buttons stand in the order they are read and tabbed to. */
  private lay() {
    const width = INSIDE / this.ids.length
    this.ids.forEach((id, i) => {
      const button = this.buttons.get(id)!
      button.style.width = `${width}px`
      button.style.transform = `translateX(${this.x(i, this.ids.length)}px)`
      this.el.append(button)
    })
  }

  private select() {
    for (const [id, button] of this.buttons) {
      button.setAttribute('aria-selected', String(id === this.at))
      button.tabIndex = id === this.at ? 0 : -1
    }
  }

  private place(isFirst: boolean) {
    const i = Math.max(0, this.ids.indexOf(this.at)), width = INSIDE / this.ids.length
    const from = i * width, until = from + width
    // The end in front leads and the one behind catches up.
    const isRight = from + until > this.left.to + this.right.to
    this.left.setPace(isRight ? 0.44 : 0.27)
    this.right.setPace(isRight ? 0.27 : 0.44)
    if (isFirst) {
      this.left.set(from)
      this.right.set(until)
      this.draw()
      return
    }
    this.left.to = from
    this.right.to = until
    this.move()
  }

  private draw() {
    this.glide.style.transform = `translateX(${this.left.x}px)`
    this.glide.style.width = `${Math.max(8, this.right.x - this.left.x)}px`
  }
}
