/**
 * Encodes the rendered film frames into what Reel plays.
 *
 *   bun scripts/film.ts <dir> [--cut land|port] [--only name,name] [--scale land=WxH,port=WxH]
 *                       [--crf av1[,h264]] [--depth 8|10] [--out dir]
 *
 * --crf is for the stops; the flights between them get a little less.
 * Reads <dir>/<cut>/cut.json and <dir>/<cut>/<segment>/00000.jpg..., writes public/film/** and
 * src/film/film.json (or <out>/film/** and <out>/film.json). ffmpeg and ffprobe come from the shell.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import type { Codec, Cut, CutName, Film, Marks, Segment, Stream } from '../src/film/film.d.ts'

interface Source {
  width: number
  height: number
  segments: { name: string, loop: boolean, fps: number, frames: number, corners: Marks, sign?: Marks, sun?: Marks }[]
}

const KEY = 12
const CUTS: CutName[] = ['land', 'port']
const POSTER_WIDTH = 1600
const POSTER_BYTES = 90_000
/** A flight is over in a moment and a stop is looked at for as long as anyone likes, so a flight may be this much rougher. */
const ROUGHER = { av1: 5, h264: 4 }

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    cut: { type: 'string' },
    only: { type: 'string' },
    scale: { type: 'string' },
    crf: { type: 'string', default: '40,22' },
    depth: { type: 'string', default: '10' },
    out: { type: 'string' },
  },
})
const input = positionals[0]
if (!input) throw new Error('usage: bun scripts/film.ts <dir> [--cut land|port] [--only a,b] [--scale land=WxH] [--crf 40,22]')

const site = resolve(import.meta.dirname, '..')
const publicDir = values.out ? resolve(values.out) : join(site, 'public')
const manifestPath = values.out ? join(resolve(values.out), 'film.json') : join(site, 'src/film/film.json')
const [av1Crf = '40', h264Crf = '22'] = values.crf.split(',')
const pixels = values.depth === '8' ? 'yuv420p' : 'yuv420p10le'
const only = values.only?.split(',')

/**
 * The frames are full-range BT.601 JPEG; everything we ship is limited-range BT.709 and says so. The
 * curve is named as sRGB, which the frames are: flagged bt709, WebKit lifts the mid tones by 7 levels.
 */
function colour(width: number, height: number, format: string): string {
  return `scale=${width}:${height}:in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709`
    + `:flags=lanczos+accurate_rnd+full_chroma_int,format=${format},`
    + `setparams=colorspace=bt709:color_primaries=bt709:color_trc=iec61966-2-1:range=tv`
}

async function run(command: string[]): Promise<string> {
  const child = Bun.spawn(['nice', ...command], { stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (code !== 0) throw new Error(`${command[0]} failed (${code})\n${err}`)
  return out
}

const ffmpeg = (args: string[]) => run(['ffmpeg', '-v', 'error', '-nostdin', '-y', ...args])

interface Probe {
  packets: { pos: string, size: string, flags: string }[]
  streams: { level: number }[]
}

async function probe(file: string): Promise<Probe> {
  return JSON.parse(await run(['ffprobe', '-v', 'error', '-show_entries', 'packet=pos,size,flags:stream=level', '-of', 'json', file])) as Probe
}

function check(info: Probe, frames: number, file: string): void {
  if (info.packets.length !== frames) throw new Error(`${file}: ${info.packets.length} chunks for ${frames} frames`)
  const stray = info.packets.findIndex((p, i) => p.flags.startsWith('K') !== (i % KEY === 0))
  if (stray >= 0) throw new Error(`${file}: key frames are not every ${KEY} (frame ${stray})`)
}

const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex').slice(0, 10)

/** Writes data under a name that changes with its content and returns its URL. */
async function publish(cut: CutName, stem: string, extension: string, data: Uint8Array): Promise<string> {
  const name = `${stem}-${hash(data)}.${extension}`
  await writeFile(join(publicDir, 'film', cut, name), data)
  return `/film/${cut}/${name}`
}

async function av1(cut: CutName, name: string, loop: boolean, frames: number, args: string[], out: string): Promise<Stream> {
  const crf = String(Number(av1Crf) + (loop ? 0 : ROUGHER.av1))
  await ffmpeg([...args, '-c:v', 'libsvtav1', '-preset', '4', '-crf', crf,
    // scm=0: it would take some of these frames for a screen recording and search them for minutes.
    '-svtav1-params', `pred-struct=1:keyint=${KEY}:irefresh-type=2:scd=0:scm=0:fast-decode=1`, '-f', 'ivf', out])
  const info = await probe(out)
  check(info, frames, out)
  // IVF: a 32 byte header, then each temporal unit behind its size and time.
  const ivf = await readFile(out)
  const chunks: Buffer[] = []
  for (let at = 32; at < ivf.length;) {
    const size = ivf.readUInt32LE(at)
    chunks.push(ivf.subarray(at + 12, at + 12 + size))
    at += 12 + size
  }
  if (chunks.length !== frames) throw new Error(`${out}: ${chunks.length} temporal units for ${frames} frames`)
  const level = String(info.streams[0]!.level).padStart(2, '0')
  return {
    file: await publish(cut, `${name}-av01`, 'bin', Buffer.concat(chunks)),
    codec: `av01.0.${level}M.${pixels === 'yuv420p' ? '08' : '10'}`,
    sizes: chunks.map((c) => c.length),
  }
}

async function h264(cut: CutName, name: string, loop: boolean, frames: number, args: string[], out: string): Promise<Stream> {
  const crf = String(Number(h264Crf) + (loop ? 0 : ROUGHER.h264))
  await ffmpeg([...args, '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-crf', crf,
    '-bf', '0', '-refs', '2', '-g', String(KEY), '-keyint_min', String(KEY), '-sc_threshold', '0', out])
  const info = await probe(out)
  check(info, frames, out)
  const mp4 = await readFile(out)
  const chunks = info.packets.map((p) => mp4.subarray(Number(p.pos), Number(p.pos) + Number(p.size)))
  const box = mp4.indexOf('avcC')
  const avcc = mp4.subarray(box + 4, box - 4 + mp4.readUInt32BE(box - 4))
  return {
    file: await publish(cut, `${name}-avc1`, 'bin', Buffer.concat(chunks)),
    codec: `avc1.${avcc.subarray(1, 4).toString('hex')}`,
    sizes: chunks.map((c) => c.length),
    description: avcc.toString('base64'),
  }
}

async function poster(cut: CutName, name: string, first: string, width: number, height: number, work: string): Promise<Segment['poster']> {
  const w = Math.min(width, POSTER_WIDTH)
  const h = Math.round((height * w) / width / 2) * 2
  const avif = join(work, 'poster.avif')
  let data: Buffer | undefined
  for (let crf = 22; crf <= 62 && (!data || data.length >= POSTER_BYTES); crf += 5) {
    await ffmpeg(['-i', first, '-vf', colour(w, h, 'yuv420p10le'), '-frames:v', '1',
      '-c:v', 'libsvtav1', '-preset', '4', '-crf', String(crf), '-f', 'avif', avif])
    data = await readFile(avif)
  }
  const jpg = join(work, 'poster.jpg')
  await ffmpeg(['-i', first, '-vf', `scale=${w}:${h}:flags=lanczos`, '-frames:v', '1', '-q:v', '5', jpg])
  return {
    avif: await publish(cut, `${name}-poster`, 'avif', data!),
    jpg: await publish(cut, `${name}-poster`, 'jpg', await readFile(jpg)),
  }
}

async function blur(first: string, work: string): Promise<string> {
  const out = join(work, 'blur.jpg')
  await ffmpeg(['-i', first, '-vf', 'scale=24:-2:flags=area', '-frames:v', '1', '-q:v', '6', out])
  return `data:image/jpeg;base64,${(await readFile(out)).toString('base64')}`
}

function size(cut: CutName, source: Source): [number, number] {
  const pair = values.scale?.split(',').map((s) => s.split('=')).find((s) => s.length === 1 || s[0] === cut)
  const [w, h] = pair?.at(-1)?.split('x').map(Number) ?? [source.width, source.height]
  if (!w || !h || w % 2 || h % 2) throw new Error(`${cut}: ${w}x${h} must be two even numbers`)
  return [w, h]
}

/** Rounded to a tenth of a pixel or so, and said once if it never changes. */
function marks(all: Marks | undefined): Marks {
  if (!all) return null
  const short = all.map((mark) => mark?.map((v) => Math.round(v * 1e5) / 1e5) ?? null)
  const first = JSON.stringify(short[0])
  return short.every((mark) => JSON.stringify(mark) === first) ? short.slice(0, 1) : short
}

const total = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0)
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`

async function encode(cut: CutName, old: Cut | undefined, work: string): Promise<Cut> {
  const source = JSON.parse(await readFile(join(input!, cut, 'cut.json'), 'utf8')) as Source
  const [width, height] = size(cut, source)
  if (only && old && (old.width !== width || old.height !== height)) {
    throw new Error(`${cut}: the manifest is ${old.width}x${old.height}; encode the whole cut to change its size`)
  }
  await mkdir(join(publicDir, 'film', cut), { recursive: true })
  const segments: Segment[] = []
  for (const { name, loop, fps, frames, corners, sign, sun } of source.segments) {
    if (only && !only.includes(name)) {
      const kept = old?.segments.find((s) => s.name === name)
      if (kept) segments.push(kept)
      continue
    }
    const folder = join(input!, cut, name)
    const first = join(folder, '00000.jpg')
    const args = ['-framerate', String(fps), '-start_number', '0', '-i', join(folder, '%05d.jpg'), '-frames:v', String(frames)]
    const segment: Segment = {
      name, loop, fps, frames,
      corners: marks(corners),
      sign: marks(sign),
      sun: marks(sun),
      av01: await av1(cut, name, loop, frames, [...args, '-vf', colour(width, height, pixels)], join(work, 'av1.ivf')),
      avc1: await h264(cut, name, loop, frames, [...args, '-vf', colour(width, height, 'yuv420p')], join(work, 'h264.mp4')),
      poster: await poster(cut, name, first, width, height, work),
      blur: await blur(first, work),
    }
    segments.push(segment)
    const bytes = async (url: string) => (await readFile(join(publicDir, url))).length
    console.log([cut.padEnd(5), name.padEnd(16), `${frames}f`.padStart(6),
      `av1 ${mb(total(segment.av01.sizes))}`.padStart(14), `h264 ${mb(total(segment.avc1.sizes))}`.padStart(15),
      `avif ${Math.round((await bytes(segment.poster.avif)) / 1000)} KB`, `jpg ${Math.round((await bytes(segment.poster.jpg)) / 1000)} KB`].join('  '))
  }
  return { width, height, key: KEY, segments }
}

/** Drops files the manifest no longer names, so old encodes do not get deployed. */
async function prune(cut: CutName, value: Cut): Promise<void> {
  const used = new Set(value.segments.flatMap((s) => [s.av01.file, s.avc1.file, s.poster.avif, s.poster.jpg]))
  for (const file of await readdir(join(publicDir, 'film', cut))) {
    if (!used.has(`/film/${cut}/${file}`)) await rm(join(publicDir, 'film', cut, file))
  }
}

const film: Film = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) as Film : { cuts: {} }
const wanted = CUTS.filter((cut) => (values.cut ? cut === values.cut : existsSync(join(input, cut, 'cut.json'))))
if (!wanted.length) throw new Error(`no cut to encode in ${input}`)

const work = await mkdtemp(join(tmpdir(), 'elpis-film-'))
try {
  for (const cut of wanted) {
    const value = await encode(cut, film.cuts[cut], work)
    film.cuts[cut] = value
    await writeFile(manifestPath, `${JSON.stringify(film)}\n`)
    await prune(cut, value)
    for (const codec of ['av01', 'avc1'] satisfies Codec[]) {
      console.log(`${cut} total ${codec}: ${mb(total(value.segments.flatMap((s) => s[codec].sizes)))}`)
    }
  }
} finally {
  await rm(work, { recursive: true, force: true })
}
