// Evaluates Persona's TypeScript core for many inputs and writes what it drew, for check.swift to
// compare the Swift port against. Usage: bun golden.ts <persona src dir> <out.json>

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const [src, out] = process.argv.slice(2)
if (!src || !out) throw new Error('usage: bun golden.ts <persona src dir> <out.json>')
// The source rounds what it writes to 0.1, and an arc adds several rounded numbers up, so a circle
// could differ by 0.15 from the truth. A copy that writes unrounded numbers compares the maths itself.
const copy = await mkdtemp(join(tmpdir(), 'persona-'))
for (const file of ['scene.ts', 'expressions.ts', 'theme.ts']) {
  let code = await Bun.file(resolve(src, file)).text()
  if (file === 'scene.ts') {
    if (!code.includes('Math.round(v * 10) / 10')) throw new Error('the rounding in scene.ts has moved')
    code = code.replace('Math.round(v * 10) / 10', 'v')
  }
  await Bun.write(join(copy, file), code)
}
const { computeScene, restInput } = await import(join(copy, 'scene.ts'))
const { EXPRESSIONS, mixFace } = await import(join(copy, 'expressions.ts'))
await rm(copy, { recursive: true })

type Input = Record<string, number> & { face: unknown }
type Segment = [string, ...number[]]

// Fixed, so the cases are the same every run.
let seed = 7
const random = (lo: number, hi: number) => {
  seed = (seed * 16807) % 2147483647
  return lo + (seed / 2147483647) * (hi - lo)
}

const input = (face: unknown, set: Record<string, number> = {}): Input => ({ ...restInput(), ...set, face })
const names = Object.keys(EXPRESSIONS)
const cases: { name: string; input: Input }[] = []
const add = (name: string, value: Input) => cases.push({ name, input: value })

for (const name of names) {
  add(`${name} rest`, input(EXPRESSIONS[name]))
  add(`${name} moving`, input(EXPRESSIONS[name], {
    ex: random(-1, 1), ey: random(-1, 1), hx: random(-1, 1), hy: random(-1, 1), bx: random(-1, 1),
    by: random(-1, 1), blinkL: random(0, 1), blinkR: random(0, 1), phase: random(0, 30),
    breath: random(-1, 1), drift: random(0, 60),
  }))
  for (const t of [0.4, 1.12]) {
    const from = names[Math.floor(random(0, names.length))]!
    add(`${from} to ${name} at ${t}`, input(mixFace(EXPRESSIONS[from], EXPRESSIONS[name], t), {
      ex: random(-1, 1), hx: random(-1, 1), bx: random(-1, 1), hy: random(-1, 1),
      phase: random(0, 30), drift: random(0, 60), breath: random(-1, 1),
    }))
  }
}
for (const x of [-1, 1]) {
  for (const y of [-1, 1]) {
    add(`corner ${x} ${y}`, input(EXPRESSIONS.neutral, { ex: x, ey: y, hx: x, hy: y, bx: x, by: y }))
    add(`against ${x} ${y}`, input(EXPRESSIONS.surprised, { ex: x, ey: y, hx: -x, hy: -y, bx: x, by: -y }))
  }
}
for (const blink of [0.5, 1]) add(`blink ${blink}`, input(EXPRESSIONS.happy, { blinkL: blink, blinkR: 1 - blink }))
for (const phase of [0.11, 0.25, 0.5, 0.75, 0.99]) {
  add(`loading phase ${phase}`, input(EXPRESSIONS.loading, { phase }))
  add(`notify phase ${phase}`, input(EXPRESSIONS.notify, { phase }))
}
for (const breath of [-1, 1]) add(`breath ${breath}`, input(EXPRESSIONS.neutral, { breath }))
for (const drift of [1.6, 4.8, 33.3]) add(`drift ${drift}`, input(EXPRESSIONS.neutral, { drift }))

const counts: Record<string, number> = { M: 2, L: 2, Q: 4, C: 6, Z: 0 }

/** A path string as absolute segments, its arcs as the two quarter curves each half circle is. */
function segments(d: string): Segment[] {
  if (d === 'M0 0Z') return []
  const list: Segment[] = []
  let x = 0
  let y = 0
  for (const [, op, rest] of d.matchAll(/([MLQCZa])([^MLQCZa]*)/g)) {
    const n = rest!.trim() ? rest!.trim().split(/[ ,]+/).map(Number) : []
    if (op === 'a') {
      const [r, , , , sweep, dx] = n as number[]
      // Sweeping 0 from the left point goes under the circle, 1 over it; the way back mirrors it.
      const side = (sweep ? -1 : 1) * Math.sign(dx!)
      const to = Math.sign(dx!)
      const k = r! * 0.5522847498
      const cx = x + to * r!
      list.push(['C', x, y + side * k, cx - to * k, y + side * r!, cx, y + side * r!])
      list.push(['C', cx + to * k, y + side * r!, x + dx!, y + side * k, x + dx!, y])
      x += dx!
      continue
    }
    if (n.length !== counts[op!]) throw new Error(`unexpected ${op} with ${n.length} numbers`)
    list.push([op!, ...n])
    if (n.length) [x, y] = n.slice(-2) as [number, number]
  }
  return list
}

const result = cases.map(({ name, input }) => {
  const scene = computeScene(input)
  const { glow, ...paths } = scene as Record<string, string> & { glow: number }
  return {
    name, input, glow,
    paths: Object.fromEntries(Object.entries(paths).map(([key, d]) => [key, segments(d as string)])),
  }
})
await Bun.write(out, JSON.stringify(result))
console.log(`${result.length} cases`)
