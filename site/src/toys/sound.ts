// A plucked string, made here: a burst of noise going round a short loop that dulls it each time. Only ever after a press.
let ctx: AudioContext | null = null
const made = new Map<number, AudioBuffer>()

function string(audio: AudioContext, pitch: number) {
  const had = made.get(pitch)
  if (had) return had
  const rate = audio.sampleRate, long = Math.floor(rate * 2.6), buffer = audio.createBuffer(1, long, rate), out = buffer.getChannelData(0), period = rate / pitch, n = Math.floor(period)
  const loop = Float32Array.from({ length: n }, () => Math.random() * 2 - 1)
  // Plucked with a thumb, not a nail.
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < n; i++) loop[i] = (loop[i]! + loop[i - 1]!) / 2
  for (let i = 0; i < long; i++) {
    const k = i % n, next = loop[(k + 1) % n]!
    out[i] = loop[k]!
    loop[k] = (loop[k]! + next) * 0.4985
  }
  const fade = rate * 0.2
  for (let i = 0; i < fade; i++) out[long - 1 - i]! *= i / fade
  made.set(pitch, buffer)
  return buffer
}

/** Only while a press is being answered may a page begin to sound, and for a finger that is as it lifts. */
export function wake() {
  if (!window.AudioContext) return
  ctx ??= new AudioContext()
  if (ctx.state !== 'running') void ctx.resume()
}

let due: { pitch: number, loud: number, at: number } | null = null
export function pluck(pitch: number, loud = 1) {
  wake()
  if (!ctx) return
  if (ctx.state === 'running') return play(ctx, pitch, loud)
  // The last string touched is heard if it wakes at once. The others are over by then.
  const audio = ctx, isFirst = !due
  due = { pitch, loud, at: performance.now() }
  if (isFirst) void audio.resume().then(() => {
    if (due && performance.now() - due.at < 250) play(audio, due.pitch, due.loud)
    due = null
  })
}

function play(audio: AudioContext, pitch: number, loud: number) {
  const source = audio.createBufferSource(), gain = audio.createGain()
  source.buffer = string(audio, pitch)
  gain.gain.value = Math.min(0.5, 0.22 + loud * 0.2)
  source.connect(gain).connect(audio.destination)
  source.start()
}
