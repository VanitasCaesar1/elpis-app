// node cut.mjs <raw folder> <marks.json> <out folder>: the shot frames become the cut the site's encoder takes.
// A loop was shot from a little before its start: its last frames melt into those, so that it comes round without a jump.
import { execFileSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const [, , raw, marksFile, out] = process.argv, facts = JSON.parse(readFileSync(marksFile, 'utf8')), { seam } = facts
const named = (folder, k) => join(folder, `${String(k).padStart(5, '0')}.jpg`), segments = []
for (const s of facts.list) {
  const from = join(raw, s.name), to = join(out, s.name)
  if (!existsSync(from)) { console.log(`no ${s.name}`); continue }
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })
  for (let k = 0; k < s.frames; k++) {
    const mix = s.loop ? (k - (s.frames - seam) + 1) / (seam + 1) : 0, at = k + 100
    if (mix <= 0) linkSync(named(from, at), named(to, k))
    else execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', named(from, at), '-i', named(from, at - s.frames), '-filter_complex', `[0]format=gbrp[a];[1]format=gbrp[b];[a][b]blend=all_expr='A*${1 - mix}+B*${mix}'`, '-q:v', '1', '-pix_fmt', 'yuvj444p', named(to, k)])
  }
  const marks = facts.marks[s.name]
  segments.push({ name: s.name, loop: s.loop, fps: facts.fps, frames: s.frames, corners: marks.some(m => m.glass) ? marks.map(m => m.glass) : null, sun: marks.some(m => m.sun) ? marks.map(m => m.sun ?? null) : null, sign: marks.some(m => m.sign) ? marks.map(m => m.sign ?? null) : null })
}
writeFileSync(join(out, 'cut.json'), JSON.stringify({ width: facts.width, height: facts.height, segments }))
console.log(segments.map(s => `${s.name} ${s.frames}`).join(', '))
