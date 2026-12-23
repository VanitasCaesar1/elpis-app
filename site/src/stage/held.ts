// One of the live apps, held in the film: laid on the glass of the phone in the picture, and only while the camera stands still in front of it.
import { laid, type Quad } from '../phone/homography.ts'
import { Phone, type AppId, type Pose } from '../phone/phone.ts'

/** The live screen comes and goes this fast; it follows the glass until it has gone. */
const FADE = 180

export class Held {
  readonly phone: Phone
  /** Covers the phone where a finger has to be able to scroll past it. A tap brings the phone close. */
  readonly cover = document.createElement('button')
  readonly host = document.createElement('div')
  /** The place the app is set out for. */
  private posed = ''
  private isOn = false
  private goneAt = 0
  quad: Quad | null = null

  constructor(stage: HTMLElement, readonly app: AppId, name: string) {
    this.host.className = 'glass'
    this.phone = new Phone(this.host, app)
    this.cover.type = 'button'
    this.cover.className = 'cover'
    this.cover.setAttribute('aria-label', `Open ${name} full screen`)
    this.host.append(this.cover)
    stage.append(this.host)
  }

  get isShown() { return this.isOn }

  /** Whether it is set out for a place. From one stop straight to another with the same app, it isn't at first. */
  isFor(place: string) { return this.posed === place }

  /** Sets the app out for a place, once, while it can't be seen. */
  prepare(place: string, pose: Pose | undefined, time: number) {
    if (this.isOn || time < this.goneAt || this.posed === place) return
    if (this.posed || pose) this.phone.pose(pose ?? { tab: this.phone.first })
    this.posed = place
    this.phone.preload()
  }

  /** `quad` is where its glass is, if the film shows it. */
  show(isPlace: boolean, quad: Quad | null, time: number) {
    // Until the live screen has come in, the one in the picture stands for it.
    const isOn = isPlace && (this.isOn || this.phone.isReady)
    if (isOn !== this.isOn) {
      this.isOn = isOn
      this.host.classList.toggle('is-on', isOn)
      if (isOn) this.phone.wake()
      else this.goneAt = time + FADE
    }
    if (!isOn && time >= this.goneAt) {
      if (this.phone.isAwake) this.phone.sleep()
      return
    }
    if (quad) this.lay(quad)
  }

  lay(quad: Quad) {
    this.quad = quad
    this.host.style.transform = laid(quad, 390, 844)
  }
}
