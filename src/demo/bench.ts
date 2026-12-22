import { Kit } from 'app-kit'
import { brain, stage } from '../elpis'

/** Walks through the app by itself and says how smoothly each part ran. */
const nap = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

/** Counts the screen refreshes the app was too busy to answer. `late` is the time lost to them, in ms a second. */
async function watch(name: string, act: () => unknown, ms: number) {
  const gaps: number[] = []
  let then = 0, isOn = true
  const tick = (now: number) => {
    if (then) gaps.push(now - then)
    then = now
    if (isOn) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  const [cpu] = Kit.vitals(), t0 = performance.now()
  await act()
  await nap(ms)
  isOn = false
  const took = performance.now() - t0, [cpu2, , memory] = Kit.vitals()
  // Asking for frames keeps the screen at full speed, so the usual gap is one refresh.
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 16.7
  const lost = gaps.reduce((sum, g) => sum + Math.max(0, g - usual * 1.5), 0)
  console.info(`BENCH ${JSON.stringify({ name, cpu: Math.round((cpu2! - cpu!) / took * 1e5), late: +(lost / took * 1000).toFixed(1), slow: gaps.filter(g => g > usual * 1.5).length, worst: Math.round(Math.max(...gaps)), hz: Math.round(1000 / usual), mb: Math.round(memory!) })}`)
}

/** Milliseconds until a tab that was opened has something in it. */
async function opens(name: string, id: string) {
  const t0 = performance.now(), app = brain.cur()
  brain.go(id, true)
  while (!stage.screens.get(`${app.id} ${id}`)?.isUp() && performance.now() - t0 < 4000) await nap(4)
  console.info(`BENCH ${JSON.stringify({ name, ms: Math.round(performance.now() - t0) })}`)
}

/** Processor time with nobody watching the frames, since watching costs some. */
async function rest(name: string, ms: number) {
  const [cpu] = Kit.vitals()
  await nap(ms)
  const [cpu2, , memory] = Kit.vitals()
  console.info(`BENCH ${JSON.stringify({ name, cpu: Math.round((cpu2! - cpu!) / ms * 1e5), mb: Math.round(memory!) })}`)
}

export async function bench() {
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  console.info(`BENCH ${JSON.stringify({ name: 'first frame', ms: Math.round(Kit.vitals()[1]! * 1000) })}`)
  await watch('starting up', () => {}, 3000)
  await rest('using an app, still', 4000)
  await watch('opening the chat', () => stage.open(), 700)
  await nap(1200)
  await watch('closing it', () => stage.full(), 1100)
  await watch('opening it again', () => stage.open(), 1100)
  await watch('next app', () => stage.goTo(1), 900)
  await watch('next app again', () => stage.goTo(2), 900)
  await rest('chat open, still', 3000)
  await watch('into that app', () => stage.full(), 1100)
  await nap(2600)
  await watch('another tab', () => brain.go(brain.cur().ui.tabs[1]!.id, true), 900)
  await watch('a third tab', () => brain.go(brain.cur().ui.tabs[2]!.id, true), 900)
  stage.goTo(3)
  stage.full()
  await nap(300)
  await opens('a tab opened at once', brain.cur().ui.tabs[1]!.id)
  await nap(2600)
  await opens('a tab opened after a look', brain.cur().ui.tabs[2]!.id)
  await watch('first keyboard', () => { stage.open(); stage.field?.focus() }, 1500)
  await watch('typing', async () => { for (const c of 'a timer for practice') { stage.type(stage.words + c); await nap(50) } }, 100)
  stage.clearInput()
  await watch('keyboard away', () => stage.field?.blur(), 900)
  brain.another()
  await nap(1200)
  await watch('it thinks', () => brain.ask('Learn guitar'), 1700)
  await nap(1500)
  void brain.ask('Never played')
  await nap(3500)
  void brain.ask('Acoustic')
  await watch('planning', () => {}, 6000)
  await watch('writing', () => {}, 24000)
  await watch('it opens', async () => { while (stage.isPlaying) await nap(50) }, 2500)
  await rest('while the rest is written', 5000)
  await nap(12000)
  await rest('done, still', 4000)
  console.info('BENCH done')
}
