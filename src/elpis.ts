import { Application } from 'nitro-ui-renderer'
import { Kit } from 'app-kit'
import { createBrain } from './brain/brain'
import { disk } from './brain/disk'
import { setLine } from './brain/talk'
import { createClaude } from './claude/claude'
import { createPurse } from './claude/purse'
import { ElpisStage } from './stage/stage'

/** Plays recorded apps back instead of asking Claude, to measure the app or film it. Null in every build people get. */
let demo: typeof import('./demo/line') | null = null
if (process.env.NITRO_PUBLIC_ELPIS_DEMO === 'bench') demo = require('./demo/line') as typeof import('./demo/line')

export const stage = new ElpisStage()

// Anthropic's SDK asks whether what it sends is a form, and Hermes has no such thing to compare with.
;(globalThis as { FormData?: unknown }).FormData ??= class {}

// The key is handed over once by `give-key.sh` and lives in this phone's Keychain. It is never part of the build.
const key = Kit.secret('ELPIS_KEY')
const purse = createPurse(disk)
let leaves = 0
Application.addOnStateChangedListener(state => { if (state === 'background') leaves++ })
setLine({
  claude: demo ? demo.demoClaude() : key ? createClaude({ key, purse, fetch: ((url: string, init: object) => fetch(url, { ...init, credentials: 'omit' })) as never, log: line => console.info(line) }) : null,
  isAway: () => Application.state === 'background',
  leaves: () => leaves,
  back: signal => new Promise(resolve => {
    if (Application.state === 'active') return resolve()
    const done = () => {
      heard.remove()
      signal.removeEventListener('abort', done)
      resolve()
    }
    const heard = Application.addOnStateChangedListener(state => { if (state === 'active') done() })
    signal.addEventListener('abort', done)
  }),
})

export const brain = createBrain(stage, { store: demo ? demo.demoStore(4) : disk })
stage.begin(brain)

// Making an app takes a couple of minutes without a touch. The screen stays on for it, and a look at another app doesn't end it.
let isBusy = false
brain.subscribe(() => {
  const now = brain.me.apps.some(a => a.job)
  if (now === isBusy) return
  // iOS may stop the app the moment it says it is done, so what was made is saved first.
  if (!now) brain.flush()
  Kit.keepGoing(isBusy = now)
  const news = now ? null : purse.news()
  // After whatever it has to say about what it made.
  if (news) setTimeout(() => stage.toast(news), 8000)
})
