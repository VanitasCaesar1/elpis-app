// A line that is typed as the film arrives. All of it is in the page from the start, whole words of it, so nothing moves and the letters keep their fit.
import { clamp } from './ease.ts'

interface Word { el: HTMLElement; text: string; /** How far each letter reaches from the word's left edge. */ ends: number[]; shown: number }

export class Typed {
  private readonly words: Word[] = []
  private readonly caret = document.createElement('i')
  private readonly length: number
  private count = -1
  private isMeasured = false

  constructor(readonly el: HTMLElement) {
    const parts = (el.textContent ?? '').trim().split(/\s+/)
    el.replaceChildren(...parts.flatMap((text, i) => {
      const word = document.createElement('span')
      word.className = 'word'
      word.textContent = text
      this.words.push({ el: word, text, ends: [], shown: -1 })
      return i ? [' ', word] : [word]
    }))
    this.length = this.words.reduce((n, { text }) => n + text.length, 0)
    this.caret.className = 'caret'
    el.append(this.caret)
    this.show(0)
  }

  /** The letters are another width now: the font has come, or the window has changed. */
  remeasure() { this.isMeasured = false }

  /** `t` is how much of the line is there, 0 to 1. */
  show(t: number) {
    const count = Math.round(clamp(t) * this.length)
    if (count === this.count) return
    this.count = count
    const isPart = count > 0 && count < this.length
    if (isPart && !this.isMeasured) this.measure()
    let left = count
    for (const word of this.words) {
      const n = Math.min(word.text.length, Math.max(0, left))
      if (n && n < word.text.length || n && left <= word.text.length) this.point(word, n)
      left -= word.text.length
      if (n === word.shown) continue
      word.shown = n
      word.el.style.visibility = n ? 'visible' : 'hidden'
      word.el.style.clipPath = n && n < word.text.length ? `inset(-30% calc(100% - ${word.ends[n - 1]}px) -30% -30%)` : ''
    }
    this.caret.classList.toggle('is-on', isPart)
  }

  private point({ el, ends }: Word, n: number) {
    // From the line's own box, so it holds however the line is laid in the picture.
    this.caret.style.translate = `${el.offsetLeft + (ends[n - 1] ?? 0)}px ${el.offsetTop}px`
  }

  private measure() {
    const probe = document.createElement('span')
    probe.className = 'probe'
    this.el.append(probe)
    for (const { text, ends } of this.words) {
      for (let i = 0; i < text.length; i++) {
        probe.textContent = text.slice(0, i + 1)
        ends[i] = probe.offsetWidth
      }
    }
    probe.remove()
    this.isMeasured = true
  }
}
