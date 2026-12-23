/**
 * Plays the film's frames on a canvas, at whatever frame it is asked for, forwards or backwards.
 *
 * One file a segment (see film.d.ts) is streamed in and decoded with WebCodecs. draw() never waits:
 * it puts up the best frame in hand and asks the decoder for the rest. Decoded frames are kept as a
 * small ring of ImageBitmaps, since a decoder has few output buffers of its own.
 */
import type { Codec, Cut, Film, Segment, Stream } from './film.d.ts'

export interface At { segment: string, frame: number }
export interface Over extends At { mix: number }
export interface Drawn extends At { over?: Over }

/** Bytes of bitmaps a decoder may keep, and the fewest and most frames that comes to. */
const BUDGET = 160e6
const RING_MIN = 16
const RING_MAX = 24
/** The ring of one getting ready, and of one that stands still: off the screen, or fading from it. */
const RING_WARM = 4
const RING_IDLE = 2
/** How far past the wanted frame to decode. Backwards it pulls in the group behind in good time. */
const AHEAD = 8
const BEHIND = 6
/**
 * When the film goes by at more frames than the screen shows, only every so many are worth having. From so
 * many frames a draw: the stride, and how many bitmaps may be made for one draw. Making one takes several
 * times as long as decoding does, and WebKit doesn't say so: it keeps its promise at once, and then the whole
 * page waits. Each stride is a multiple of the one before, so that slowing down can use what is there, and at
 * the last only key frames are decoded.
 */
const PACES = [
  { from: 0, stride: 1, makes: 1 },
  { from: 1.5, stride: 2, makes: 1 },
  { from: 3, stride: 4, makes: 2 },
  { from: 6.5, stride: 12, makes: 2 },
] as const
/** Further than this in one draw is a jump, which wants its exact frame at once. */
const JUMP = 30
/** Draws without movement after which the film has come to a stop. */
const SETTLE = 3
/** Chunks given to a decoder and not yet turned into bitmaps. */
const IN_FLIGHT = 8
/** A decoder this quiet with chunks inside it is holding them back and needs a flush. */
const STALL_MS = 60
/** A jump may throw away queued work, but not so often that a fling never gets a frame out. */
const RESET_MS = 80
const PREWARM = 8
/** Frames that must be here before a part that is still coming in may start. */
const LEAD = 24
const MAX_FAILURES = 3

const COLOUR: VideoColorSpaceInit = { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'bt709', fullRange: false }

function bytes(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

function config(stream: Stream, cut: Cut): VideoDecoderConfig {
  return {
    codec: stream.codec,
    codedWidth: cut.width,
    codedHeight: cut.height,
    colorSpace: COLOUR,
    optimizeForLatency: true,
    ...(stream.description ? { description: bytes(stream.description) } : {}),
  }
}

/** The file of one segment, filled as it arrives. */
class Clip {
  readonly offsets: number[] = [0]
  readonly data: Uint8Array<ArrayBuffer>
  readonly abort = new AbortController()
  received = 0
  done: Promise<void> = Promise.resolve()

  constructor(readonly stream: Stream) {
    for (const size of stream.sizes) this.offsets.push(this.offsets.at(-1)! + size)
    this.data = new Uint8Array(this.offsets.at(-1)!)
  }

  chunk(i: number): Uint8Array<ArrayBuffer> | null {
    const end = this.offsets[i + 1]!
    return end <= this.received ? this.data.subarray(this.offsets[i], end) : null
  }

  async fetch(): Promise<void> {
    const response = await fetch(this.stream.file, { signal: this.abort.signal })
    if (!response.ok || !response.body) throw new Error(`${this.stream.file}: ${response.status}`)
    const reader = response.body.getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      this.data.set(part.value, this.received)
      this.received += part.value.length
    }
    if (this.received !== this.data.length) throw new Error(`${this.stream.file}: cut short`)
  }
}

/** How fast the film is going by, and which frames that makes worth having. */
class Pace {
  stride = 1
  /** Bitmaps that may still be made before the next draw, by all tracks together. */
  makes = 1
  private speed = 0
  private quiet = 0
  private last: At | null = null

  step(at: At): void {
    const { last } = this
    this.last = { segment: at.segment, frame: at.frame }
    // From one part into the next it goes on as it was.
    if (last?.segment === at.segment) {
      const step = Math.abs(at.frame - last.frame)
      this.quiet = step ? 0 : this.quiet + 1
      this.speed = step > JUMP || this.quiet >= SETTLE ? 0 : this.speed + (step - this.speed) * 0.4
    }
    // Slowing down takes a little more than speeding up, or a speed between two would decode everything twice.
    const up = this.find(1), down = this.find(0.7)
    const now = up.stride > this.stride || !this.speed ? up : down.stride < this.stride ? down : PACES.find((p) => p.stride === this.stride)!
    this.stride = now.stride
    this.makes = now.makes
  }

  private find(share: number) {
    return PACES.findLast(({ from }) => this.speed >= from * share)!
  }
}

/** One decoder and the frames it has made of one segment. */
class Track {
  readonly frames = new Map<number, ImageBitmap>()
  /** The frame of this segment last put on the canvas. */
  shown: number | null = null
  private want = -1
  private direction = 1
  private ring = RING_MIN
  private decoder: VideoDecoder | null = null
  private readonly pending = new Set<number>()
  /** Decoded, and waiting to be made into bitmaps. */
  private readonly waiting = new Map<number, VideoFrame>()
  private inside = 0
  private converting = 0
  /** The chunk the decoder can take next without a key frame. */
  private cursor = -1
  private generation = 0
  private failures = 0
  private resetAt = 0
  private stall = 0
  private closed = false

  constructor(
    readonly segment: Segment,
    private readonly clip: Clip,
    private readonly cut: Cut,
    private readonly pace: Pace,
  ) {}

  aim(frame: number, ring: number, direction?: number): void {
    const n = this.segment.frames
    // Coming in near the end of a move means travelling backwards.
    if (this.want < 0) {
      this.direction = !this.segment.loop && frame > n / 2 ? -1 : 1
      this.want = frame
    }
    let step = frame - this.want
    if (this.segment.loop && Math.abs(step) > n / 2) step -= Math.sign(step) * n
    if (direction) this.direction = direction
    else if (step) this.direction = Math.sign(step)
    this.want = frame
    this.ring = ring
    this.trim()
    this.make()
    this.pump()
  }

  /** It said it could decode this and can't. */
  get isBroken() { return this.failures >= MAX_FAILURES }

  /** Off screen: keeps the frame it showed, ready for a return, and asks for nothing new. */
  rest(): void {
    this.ring = RING_IDLE
    if (this.shown !== null) this.want = this.shown
    this.trim()
  }

  /** The wanted frame, or else the nearest to it on the way there from what is showing. */
  best(): number | null {
    if (this.frames.has(this.want)) return this.want
    let found: number | null = null
    for (const i of this.frames.keys()) {
      if (this.shown !== null && (i - this.shown) * (i - this.want) > 0) continue
      if (found === null || Math.abs(i - this.want) < Math.abs(found - this.want)) found = i
    }
    return found
  }

  close(): void {
    this.closed = true
    this.drop()
    for (const bitmap of this.frames.values()) bitmap.close()
    this.frames.clear()
  }

  private drop(): void {
    this.generation++
    clearTimeout(this.stall)
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close()
    this.decoder = null
    for (const frame of this.waiting.values()) frame.close()
    this.waiting.clear()
    this.pending.clear()
    this.inside = 0
    this.converting = 0
    this.cursor = -1
  }

  /** How far a frame is from the wanted one in the direction of travel; passed frames count last. */
  private rank(i: number): number {
    const n = this.segment.frames
    let d = (i - this.want) * this.direction
    if (this.segment.loop) d = ((d % n) + n) % n
    if (this.segment.loop && d > n / 2) d -= n
    return d >= 0 ? d : n - d
  }

  private trim(): void {
    while (this.frames.size > this.ring) {
      let worst = -1
      for (const i of this.frames.keys()) if (worst < 0 || this.rank(i) > this.rank(worst)) worst = i
      this.frames.get(worst)!.close()
      this.frames.delete(worst)
    }
  }

  private worthKeeping(i: number): boolean {
    if (i % this.pace.stride) return false
    if (this.rank(i) < this.ring || Math.abs(i - this.want) <= 2) return true
    // Something on the way there is better than a still picture, as long as making it holds nothing up.
    return !this.converting && (this.shown === null || Math.abs(i - this.want) < Math.abs(this.shown - this.want))
  }

  private needed(): number[] {
    const n = this.segment.frames
    const { stride } = this.pace
    const reach = Math.min(Math.max(this.direction > 0 ? AHEAD : BEHIND, stride * 3), n)
    const list: number[] = []
    for (let step = 0; step < reach && list.length < this.ring; step++) {
      let i = this.want + step * this.direction
      if (this.segment.loop) i = (i + n) % n
      if (i >= 0 && i < n && !(i % stride)) list.push(i)
    }
    return list
  }

  private open(): VideoDecoder {
    const decoder = new VideoDecoder({
      output: (frame) => this.receive(frame),
      error: () => {
        if (this.decoder !== decoder) return
        this.failures++
        this.drop()
        this.pump()
      },
    })
    decoder.configure(config(this.clip.stream, this.cut))
    return decoder
  }

  pump(): void {
    if (this.closed || this.isBroken) return
    if (this.decoder?.state === 'closed') this.drop()
    const needed = this.needed()
    let fed = false
    while (!this.isBroken && this.pending.size < IN_FLIGHT) {
      const missing = needed.find((i) => !this.frames.has(i) && !this.pending.has(i))
      if (missing === undefined) break
      const key = missing - (missing % this.cut.key)
      const carryOn = this.cursor >= key && this.cursor <= missing
      const next = carryOn ? this.cursor : key
      const data = this.clip.chunk(next)
      if (!data) break
      const stale = !carryOn && this.pending.size > 0 && !needed.some((i) => this.pending.has(i))
      if (stale && performance.now() - this.resetAt > RESET_MS) {
        this.resetAt = performance.now()
        this.drop()
      }
      try {
        this.decoder ??= this.open()
        this.decoder.decode(new EncodedVideoChunk({ type: next % this.cut.key ? 'delta' : 'key', timestamp: next, data }))
      } catch {
        this.failures++
        this.drop()
        continue
      }
      this.pending.add(next)
      this.inside++
      this.cursor = next + 1
      fed = true
    }
    if (fed) this.watch()
  }

  private watch(): void {
    clearTimeout(this.stall)
    this.stall = window.setTimeout(() => {
      const decoder = this.decoder
      if (!decoder || decoder.state !== 'configured' || !this.inside) return
      // After a flush the next chunk has to be a key frame.
      this.cursor = -1
      decoder.flush().catch(() => {})
    }, STALL_MS)
  }

  private receive(frame: VideoFrame): void {
    const i = frame.timestamp
    this.inside--
    this.failures = 0
    if (this.inside) this.watch()
    else clearTimeout(this.stall)
    if (this.waiting.has(i)) frame.close()
    else if (this.frames.has(i)) {
      frame.close()
      this.pending.delete(i)
    } else this.waiting.set(i, frame)
    this.make()
    this.pump()
  }

  /** Makes bitmaps of what is waiting, the one wanted soonest first, for as long as there are any to make. */
  private make(): void {
    for (const [i, frame] of this.waiting) {
      if (this.worthKeeping(i)) continue
      frame.close()
      this.waiting.delete(i)
      this.pending.delete(i)
    }
    while (this.waiting.size && this.pace.makes > 0) {
      const i = [...this.waiting.keys()].reduce((a, b) => this.rank(b) < this.rank(a) ? b : a)
      const frame = this.waiting.get(i)!
      this.waiting.delete(i)
      this.pace.makes--
      this.convert(i, frame)
    }
  }

  private convert(i: number, frame: VideoFrame): void {
    const generation = this.generation
    this.converting++
    createImageBitmap(frame).then((bitmap) => {
      if (this.closed || generation !== this.generation) return bitmap.close()
      this.converting--
      this.pending.delete(i)
      this.frames.set(i, bitmap)
      this.trim()
      this.pump()
    }, () => {
      if (generation !== this.generation) return
      this.converting--
      this.pending.delete(i)
    }).finally(() => frame.close())
  }
}

export class Reel {
  private readonly context: CanvasRenderingContext2D
  private readonly clips = new Map<string, Clip>()
  /** At most two: the segment on screen and the one it is fading into or about to reach. */
  private readonly tracks = new Map<string, Track>()
  private readonly pace = new Pace()
  /** Asked for and not freed since: a load may still be waiting for the codec to be chosen. */
  private readonly wanted = new Set<string>()
  private readonly codec: Promise<Codec | null>
  private chosen: Codec | null = null
  private drawn: Drawn | null = null
  private destroyed = false

  /** codec overrides the choice made for this browser. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly cut: Cut, codec?: Codec) {
    canvas.width = cut.width
    canvas.height = cut.height
    this.context = canvas.getContext('2d', { alpha: false })!
    this.codec = codec ? Promise.resolve(codec) : Reel.choose({ cuts: { land: cut } })
    document.addEventListener('visibilitychange', this.onVisibility)
    canvas.addEventListener('contextrestored', this.onRestored)
  }

  /** AV1 where it decodes smoothly and is not beaten on power by H.264; null means show posters. `failed` are the ones already tried in vain. */
  static async choose(film: Film, failed: readonly Codec[] = []): Promise<Codec | null> {
    const cut = film.cuts.land ?? film.cuts.port
    const segment = cut?.segments[0]
    if (!cut || !segment || typeof VideoDecoder === 'undefined') return null

    const rate = async (codec: Codec) => {
      const stream = segment[codec]
      if (failed.includes(codec)) return null
      try {
        if (!(await VideoDecoder.isConfigSupported(config(stream, cut))).supported) return null
      } catch {
        return null
      }
      try {
        const average = stream.sizes.reduce((a, b) => a + b, 0) / stream.sizes.length
        const info = await navigator.mediaCapabilities.decodingInfo({
          type: 'file',
          video: {
            contentType: `video/mp4; codecs="${stream.codec}"`,
            width: cut.width,
            height: cut.height,
            // Scrubbing runs at up to 120 frames a second.
            framerate: 120,
            bitrate: Math.round(average * 8 * 120),
          },
        })
        return { smooth: info.supported && info.smooth, efficient: info.powerEfficient }
      } catch {
        return { smooth: true, efficient: false }
      }
    }

    const [av1, h264] = await Promise.all([rate('av01'), rate('avc1')])
    if (av1?.smooth && (av1.efficient || !h264?.efficient)) return 'av01'
    if (h264) return 'avc1'
    return av1 ? 'av01' : null
  }

  load(name: string): Promise<void> {
    const segment = this.segment(name)
    this.wanted.add(name)
    return this.codec.then((codec) => {
      if (this.destroyed || !this.wanted.has(name)) return
      if (!codec) throw new Error('this browser cannot decode the film')
      this.chosen = codec
      let clip = this.clips.get(name)
      if (!clip) {
        const made = new Clip(segment[codec])
        this.clips.set(name, made)
        made.done = made.fetch().catch((error: unknown) => {
          if (made.abort.signal.aborted) return
          this.free(name)
          throw error
        })
        clip = made
      }
      return clip.done
    })
  }

  loaded(name: string): number {
    const clip = this.clips.get(name)
    return clip ? clip.received / clip.data.length : 0
  }

  /** Whether a frame and the moment after it have come in, or with no frame named, all of them. */
  holds(name: string, frame = Infinity): boolean {
    const clip = this.clips.get(name)
    return !!clip && clip.received >= clip.offsets[Math.min(clip.offsets.length - 1, frame + LEAD)]!
  }

  /** The codec it was playing, once that has turned out not to work here. */
  get failed(): Codec | null { return [...this.tracks.values()].some((t) => t.isBroken) ? this.chosen : null }

  /** Something else has been drawn on the canvas, so whatever comes next has to be painted. */
  forget(): void {
    this.drawn = null
    for (const track of this.tracks.values()) track.shown = null
  }

  free(name: string): void {
    this.wanted.delete(name)
    this.clips.get(name)?.abort.abort()
    this.clips.delete(name)
    this.tracks.get(name)?.close()
    this.tracks.delete(name)
  }

  /** Call every animation frame. Returns what is really on the canvas, or null while it is blank. */
  draw(at: At, over?: Over): Drawn | null {
    if (this.destroyed || document.hidden) return this.drawn
    const next = over && over.segment !== at.segment ? over : undefined
    this.pace.step(at)
    const ring = Math.min(RING_MAX, Math.max(RING_MIN, Math.floor(BUDGET / (this.cut.width * this.cut.height * 4))))

    const names = [at.segment, next?.segment ?? this.prewarm(at)]
    const base = this.track(at.segment, names)
    base?.aim(this.clamp(base, at.frame), ring)
    let top: Track | undefined
    if (next) {
      top = this.track(next.segment, names)
      top?.aim(this.clamp(top, next.frame), RING_IDLE)
    }
    for (const [name, track] of this.tracks) {
      if (!names.includes(name)) track.rest()
    }

    const frame = base?.best()
    if (base && frame != null) this.paint(base, frame, top, next?.mix)
    return this.drawn
  }

  destroy(): void {
    this.destroyed = true
    for (const name of [...this.clips.keys()]) this.free(name)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.canvas.removeEventListener('contextrestored', this.onRestored)
  }

  private paint(base: Track, frame: number, top: Track | undefined, mix = 0): void {
    const upper = mix > 0 ? top?.best() : null
    const next: Drawn = { segment: base.segment.name, frame }
    if (top && upper != null) next.over = { segment: top.segment.name, frame: upper, mix: Math.min(mix, 1) }
    const was = this.drawn
    if (was && was.segment === next.segment && was.frame === next.frame && was.over?.segment === next.over?.segment
      && was.over?.frame === next.over?.frame && was.over?.mix === next.over?.mix) return

    this.context.globalAlpha = 1
    this.context.drawImage(base.frames.get(frame)!, 0, 0)
    base.shown = frame
    if (top && next.over) {
      this.context.globalAlpha = next.over.mix
      this.context.drawImage(top.frames.get(next.over.frame)!, 0, 0)
      top.shown = next.over.frame
    }
    this.drawn = next
  }

  /** Near the end of a move, starts on its neighbour so that crossing over does not stall. */
  private prewarm(at: At): string | undefined {
    const index = this.cut.segments.findIndex((s) => s.name === at.segment)
    const segment = this.cut.segments[index]
    if (!segment || segment.loop) return undefined
    const forwards = at.frame >= segment.frames - PREWARM
    if (!forwards && at.frame >= PREWARM) return undefined
    const neighbour = this.cut.segments[index + (forwards ? 1 : -1)]
    if (!neighbour || !this.clips.has(neighbour.name)) return undefined
    const names = [at.segment, neighbour.name]
    this.track(neighbour.name, names)?.aim(forwards ? 0 : neighbour.frames - 1, RING_WARM, forwards ? 1 : -1)
    return neighbour.name
  }

  private track(name: string, keep: (string | undefined)[]): Track | undefined {
    const found = this.tracks.get(name)
    if (found) return found
    const clip = this.clips.get(name)
    if (!clip || !this.chosen) return undefined
    if (this.tracks.size >= 2) {
      const [spare, old] = [...this.tracks].find(([n]) => !keep.includes(n))!
      old.close()
      this.tracks.delete(spare)
    }
    const track = new Track(this.segment(name), clip, this.cut, this.pace)
    this.tracks.set(name, track)
    return track
  }

  private clamp(track: Track, frame: number): number {
    const n = track.segment.frames
    const whole = Math.round(frame)
    return track.segment.loop ? ((whole % n) + n) % n : Math.min(n - 1, Math.max(0, whole))
  }

  private segment(name: string): Segment {
    const segment = this.cut.segments.find((s) => s.name === name)
    if (!segment) throw new Error(`no segment called ${name}`)
    return segment
  }

  /** A hidden tab may lose its decoders at any time, so give them up and start again on return. */
  private readonly onVisibility = () => {
    if (!document.hidden) return
    for (const track of this.tracks.values()) track.close()
    this.tracks.clear()
  }

  private readonly onRestored = () => this.forget()
}
