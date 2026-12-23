import type { Change } from '../phone/screens.ts'

// The plan the running app made: 27 runs, each as tall as the minutes it asks you to run.
const PLAN: number[][][] = [
  [Array(8).fill(1)], [Array(6).fill(1.5)], [[1.5, 3, 1.5, 3]], [[3, 5, 3, 5]], [[5, 5, 5], [8, 8], [20]], [[5, 8, 5], [10, 10], [25]], [[25]], [[28]], [[30]],
]
interface Run { week: number, day: number, parts: number[], all: number }
const RUNS: Run[] = PLAN.flatMap((week, w) => [0, 1, 2].map(d => { const parts = week[d] ?? week[0]!; return { week: w + 1, day: d + 1, parts, all: parts.reduce((a, b) => a + b, 0) } }))

const minutes = (n: number) => `${String(n).replace('.5', '½')} ${n === 1 ? 'minute' : 'minutes'}`
function told({ parts }: Run) {
  const [first] = parts
  if (parts.length === 1) return `Run ${minutes(first!)} without stopping.`
  if (parts.every(p => p === first)) return `Run ${minutes(first!)}, ${parts.length === 2 ? 'twice' : parts.length === 3 ? 'three times' : `${parts.length} times`}.`
  return `Run ${parts.slice(0, -1).map(p => String(p).replace('.5', '½')).join(', ')} and ${minutes(parts.at(-1)!)}.`
}

/** `does` hears which run is next, as the app keeps it. */
export function runs(host: HTMLElement, does: (change: Change) => void) {
  // A bar is made of what is run without a rest: eight single minutes at first, and half an hour in one piece at last.
  host.innerHTML = `<div class="bib"><b></b><p></p></div><div class="bars">${RUNS.map((r, i) => `<i style="--v:${r.all / 30};--i:${i}">${r.parts.map(p => `<b style="flex:${p}"></b>`).join('')}</i>`).join('')}</div>
<input type="range" min="1" max="${RUNS.length}" value="1" aria-label="A run in the plan">`
  const range = host.querySelector('input')!, bars = [...host.querySelectorAll<HTMLElement>('.bars i')], bib = host.querySelector<HTMLElement>('.bib')!
  const words = host.closest('section')!.querySelector<HTMLElement>('.words')!
  let at = 0
  function show(n: number) {
    if (n === at) return
    const run = RUNS[n - 1]!, isFirst = !at
    at = n
    range.value = String(n)
    range.setAttribute('aria-valuetext', `Run ${n}, week ${run.week}, day ${run.day}. ${told(run)}`)
    bars.forEach((b, i) => { b.classList.toggle('is-done', i < n - 1); b.classList.toggle('is-now', i === n - 1) })
    bib.querySelector('b')!.textContent = String(n)
    bib.querySelector('p')!.innerHTML = `<span>Week ${run.week}, day ${run.day}</span>${told(run)}`
    host.style.setProperty('--n', String((n - 0.5) / RUNS.length))
    lift()
    // Someone running, or with runs of their own done, keeps them.
    if (!isFirst) does(({ active, done }) => active || (done as { date: string }[]).some(d => d.date) ? {} : { nextRun: n, done: RUNS.slice(0, n - 1).map((_, i) => ({ run: i + 1, date: '' })) })
  }
  /** The number hangs clear of every bar it is over. */
  function lift() {
    // Beside the phone the words are above it: the tallest bar leaves room for the number under them.
    host.style.setProperty('--room', `${Math.round((words.offsetParent!.clientHeight - words.offsetTop - words.offsetHeight - bib.offsetHeight - 24) / 0.8)}px`)
    const half = Math.min(0.5, bib.offsetWidth / (host.clientWidth || 1) / 2), mid = Math.min(1 - half, Math.max(half, (at - 0.5) / RUNS.length))
    host.style.setProperty('--now', String(Math.max(...RUNS.filter((_, i) => (i + 1) / RUNS.length > mid - half && i / RUNS.length < mid + half).map(r => r.all / 30))))
  }
  new ResizeObserver(() => requestAnimationFrame(lift)).observe(host)
  range.addEventListener('input', () => show(Number(range.value)))
  // By hand wherever the hand is: a finger would have to find the slider's own knob, which nobody can see.
  const follow = (e: PointerEvent) => {
    const { left, width } = host.getBoundingClientRect()
    show(Math.min(RUNS.length, Math.max(1, Math.ceil(((e.clientX - left) / width) * RUNS.length))))
  }
  host.addEventListener('pointerdown', follow)
  host.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) follow(e) })
  show(1)
  return () => {}
}
