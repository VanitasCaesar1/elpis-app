/** Runs inside the browser: everything it needs has to be declared within measure(). */
import type { Codec, Cut } from '../src/film/film.d.ts'
import type { At, Drawn, Reel, Over } from '../src/film/reel.ts'

export async function measure({ cut, move, loop, codec }: { cut: Cut, move: string, loop: string, codec: Codec | undefined }) {
  // Count what is alive, to see that nothing piles up.
  const live = { frames: 0, maxFrames: 0, bitmaps: 0, maxBitmaps: 0, decoders: 0, maxDecoders: 0, decodes: 0, convertMs: 0, converts: 0 }
  const made: VideoDecoder[] = []
  const Native = VideoDecoder
  window.VideoDecoder = class extends Native {
    constructor(init: VideoDecoderInit) {
      super({
        error: init.error,
        output: (frame) => {
          live.maxFrames = Math.max(live.maxFrames, ++live.frames)
          const close = frame.close.bind(frame)
          frame.close = () => { live.frames--; close() }
          init.output(frame)
        },
      })
      made.push(this)
      live.maxDecoders = Math.max(live.maxDecoders, made.filter((d) => d.state !== 'closed').length)
    }

    override decode(chunk: EncodedVideoChunk) {
      live.decodes++
      super.decode(chunk)
    }
  }
  const convert = window.createImageBitmap.bind(window)
  window.createImageBitmap = async (source: ImageBitmapSource) => {
    const start = performance.now()
    const promise = convert(source)
    live.convertMs += performance.now() - start
    live.converts++
    const bitmap = await promise
    live.maxBitmaps = Math.max(live.maxBitmaps, ++live.bitmaps)
    const close = bitmap.close.bind(bitmap)
    bitmap.close = () => { if (bitmap.width) live.bitmaps--; close() }
    return bitmap
  }

  const url = '/reel.js'
  const module = await import(/* @vite-ignore */ url) as { Reel: typeof Reel }
  const canvas = document.querySelector('canvas')!
  const chosen = await module.Reel.choose({ cuts: { land: cut } })
  const reel = new module.Reel(canvas, cut, codec)
  const context = canvas.getContext('2d')!

  const tick = () => new Promise<number>((done) => requestAnimationFrame(done))
  const soon = () => new Promise<void>((done) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => done()
    channel.port2.postMessage(0)
  })
  const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

  const draws: number[] = []
  const draw = (at: At, over?: Over) => {
    const start = performance.now()
    const drawn = reel.draw(at, over)
    draws.push(performance.now() - start)
    return drawn
  }
  const shows = (drawn: Drawn | null, at: At) => drawn?.segment === at.segment && drawn.frame === at.frame

  /** Milliseconds until the frame is on the canvas, or -1 after a second. */
  const reach = async (at: At) => {
    const start = performance.now()
    while (performance.now() - start < 1000) {
      if (shows(draw(at), at)) return performance.now() - start
      await soon()
    }
    return -1
  }

  const loadStart = performance.now()
  await Promise.all([move, loop].map((name) => reel.load(name)))
  const loadMs = performance.now() - loadStart
  const firstMs = await reach({ segment: move, frame: 0 })

  // Colour and identity: against the source JPEG as this browser draws it, and its two neighbours.
  const reference = new OffscreenCanvas(cut.width, cut.height).getContext('2d', { willReadFrequently: true })!
  const source = async (segment: string, frame: number) => {
    const blob = await (await fetch(`/${segment}/${String(frame).padStart(5, '0')}.jpg`)).blob()
    const bitmap = await convert(blob)
    reference.drawImage(bitmap, 0, 0, cut.width, cut.height)
    bitmap.close()
    return reference.getImageData(0, 0, cut.width, cut.height).data
  }
  const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    const sum = [0, 0, 0]
    const bias = [0, 0, 0]
    let n = 0
    for (let i = 0; i < a.length; i += 4 * 7, n++) {
      for (let c = 0; c < 3; c++) {
        sum[c]! += Math.abs(a[i + c]! - b[i + c]!)
        bias[c]! += a[i + c]! - b[i + c]!
      }
    }
    return { mean: sum.map((v) => v / n), bias: bias.map((v) => +(v / n).toFixed(2)) }
  }
  const round = (v: number) => +v.toFixed(2)
  const end = cut.segments.find((s) => s.name === move)!.frames - 1
  const colour = []
  let wrong = 0
  for (const [segment, frame] of [[move, 0], [move, 37], [move, 88], [move, 120], [move, end], [loop, 5], [loop, 61], [loop, 95]] as const) {
    if (await reach({ segment, frame }) < 0) wrong++
    const got = context.getImageData(0, 0, cut.width, cut.height).data
    const own = difference(got, await source(segment, frame))
    const total = (d: number[]) => d[0]! + d[1]! + d[2]!
    const count = cut.segments.find((s) => s.name === segment)!.frames
    const others = []
    for (const other of [frame - 1, frame + 1]) {
      if (other >= 0 && other < count) others.push(total(difference(got, await source(segment, other)).mean))
    }
    const nearest = Math.min(...others)
    if (total(own.mean) >= nearest) wrong++
    colour.push({ segment, frame, mean: own.mean.map(round), bias: own.bias, nearestNeighbour: round(nearest / 3) })
  }

  /** Travels a segment one animation frame at a time and reports how often the picture kept up. */
  const travel = async (segment: string, from: number, step: number, ticks: number, perTick = true) => {
    const n = cut.segments.find((s) => s.name === segment)!.frames
    await reach({ segment, frame: from })
    await sleep(150)
    let exact = 0
    let fresh = 0
    let worst = 0
    let last = -1
    const before = draws.length
    const start = performance.now()
    let frame = from
    for (let i = 0; i < ticks; i++) {
      if (perTick) await tick()
      frame = (((from + Math.round((i + 1) * step)) % n) + n) % n
      const drawn = draw({ segment, frame })!
      let lag = Math.abs(drawn.frame - frame)
      lag = Math.min(lag, n - lag)
      if (!lag) exact++
      if (drawn.frame !== last) fresh++
      last = drawn.frame
      worst = Math.max(worst, lag)
    }
    const spent = draws.slice(before)
    return { ticks, exact, newPicture: fresh, worstLagFrames: worst, tickMs: round((performance.now() - start) / ticks), maxDrawMs: round(Math.max(...spent)) }
  }

  const tickStart = performance.now()
  for (let i = 0; i < 30; i++) await tick()
  const rafMs = round((performance.now() - tickStart) / 30)

  const forward1 = await travel(move, 0, 1, 120)
  const forward2 = await travel(move, 0, 2, 70)
  const reverse1 = await travel(move, end, -1, 120)
  const reverse2 = await travel(move, end, -2, 70)
  const loop60 = await travel(loop, 0, 1, 200)
  const loopBack = await travel(loop, 0, -2, 90)

  const jumps: number[] = []
  let at = 0
  for (const frame of [130, 11, 100, 101, 71, end, 0, 119, 13, 148, 95, 23, 139, 47, 127, 59]) {
    jumps.push(await reach({ segment: move, frame }))
    at = frame
    await sleep(60)
  }
  const across: number[] = []
  for (const frame of [3, 100, 51]) {
    across.push(await reach({ segment: loop, frame }))
    across.push(await reach({ segment: move, frame }))
  }

  // Standing still decodes nothing, once it has what comes next in hand.
  const stand = async (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      await tick()
      draw({ segment: move, frame: 51 })
    }
  }
  await stand(30)
  const idleFrom = live.decodes
  await stand(30)
  const decodedWhileStill = live.decodes - idleFrom

  // One part melting into the next, as the page does it: the one before stands still on top and fades.
  await reach({ segment: move, frame: end })
  let melted = 0
  for (let i = 0; i < 60; i++) {
    await tick()
    const drawn = draw({ segment: loop, frame: i }, { segment: move, frame: end, mix: 1 - i / 60 })!
    if (drawn.segment === loop && drawn.frame === i && drawn.over?.frame === end) melted++
  }

  // A decoder lost under us, then the tab going away and coming back.
  for (const decoder of made) if (decoder.state !== 'closed') decoder.close()
  const afterLoss = await reach({ segment: move, frame: 66 })
  let hidden = true
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
  await sleep(100)
  const whileHidden = { decoders: made.filter((d) => d.state !== 'closed').length, bitmaps: live.bitmaps }
  hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  const afterReturn = await reach({ segment: move, frame: 140 })

  reel.free(loop)
  const freed = reel.loaded(loop)
  reel.destroy()
  await sleep(200)

  const sorted = [...draws].sort((a, b) => a - b)
  const ms = (list: number[]) => {
    const s = [...list].sort((a, b) => a - b)
    return { median: round(s[s.length >> 1]!), max: round(s.at(-1)!), failed: s.filter((v) => v < 0).length }
  }
  return {
    chosen,
    codec: codec ?? chosen,
    size: `${cut.width}x${cut.height}`,
    loadMs: round(loadMs),
    firstFrameMs: round(firstMs),
    colour,
    wrongFrames: wrong,
    rafMs,
    forward1,
    forward2,
    reverse1,
    reverse2,
    loop60,
    loopBack,
    jumpMs: ms(jumps),
    jumps: jumps.map(Math.round),
    acrossSegmentsMs: across.map(Math.round),
    lastJumpTarget: at,
    decodedWhileStill,
    meltExactOf60: melted,
    afterLostDecoderMs: round(afterLoss),
    whileHidden,
    afterReturnMs: round(afterReturn),
    loadedAfterFree: freed,
    draw: {
      calls: sorted.length,
      meanMs: round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
      p99Ms: round(sorted[Math.floor(sorted.length * 0.99)]!),
      maxMs: round(sorted.at(-1)!),
    },
    createImageBitmapMainMs: round(live.convertMs / live.converts),
    live: { ...live, decodersOpenAtEnd: made.filter((d) => d.state !== 'closed').length },
  }
}
