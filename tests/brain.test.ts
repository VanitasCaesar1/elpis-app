import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { createBrain } from '../src/brain/brain'
import { setServer } from '../src/brain/talk'
import { startingWants } from '../src/brain/wants'
import { start } from './pretend'
import { pretendStage, until } from './stage'

let server: ReturnType<typeof start>
beforeAll(() => { server = start({ port: 0 }) })
afterAll(() => server.stop())
beforeEach(() => {
  setServer(server.url)
  server.settings.speed = 200
  server.asked.length = 0
})

const open = (store = new Map<string, string>()) => {
  const stage = pretendStage()
  return { brain: createBrain(stage, { store }), stage, store }
}

/** An app with three finished screens. */
async function guitar(store = new Map<string, string>()) {
  const made = open(store)
  await made.brain.ask('Learn guitar', { tapped: true })
  await made.brain.ask('Never played', { tapped: true })
  await made.brain.ask('Acoustic', { tapped: true })
  made.stage.out = false
  made.stage.dismiss()
  return made
}

const talk = (b: ReturnType<typeof open>['brain']) => b.cur().talk
const last = (b: ReturnType<typeof open>['brain']) => talk(b).at(-1)!
const screens = () => server.asked.filter((r) => r.path === '/api/screen')

describe('the first app', () => {
  test('a want, two questions, then three finished screens', async () => {
    const { brain, stage } = open()
    await brain.ask('Learn guitar', { tapped: true })
    expect(brain.cur().ask?.text).toBe('Where are you starting from?')
    expect(brain.cur().want).toBe('Learn guitar')
    await brain.ask('Never played', { tapped: true })
    expect(brain.cur().ask?.options).toContain('Acoustic')
    expect(brain.cur().asked).toBe(2)
    await brain.ask('Acoustic', { tapped: true })
    const a = brain.cur()
    expect(a.ui.name).toBe('First Frets')
    expect(a.ui.tabs.map((t) => [t.id, !!t.code, !!t.making, !!t.failed])).toEqual([['chords', true, false, false], ['strum', true, false, false], ['tune', true, false, false]])
    expect(a.job).toBeNull()
    expect(a.pending).toBeNull()
    expect(a.past).toEqual([])
    expect(a.data).not.toEqual({})
    expect(a.ideas.length).toBeGreaterThan(0)
    expect(stage.of('watchBuild').length).toBeGreaterThan(0)
    expect(stage.of('draft').length).toBeGreaterThan(0)
    expect(stage.of('inspect').length).toBe(3)
    expect(stage.of('say').some(([t]) => String(t).endsWith('is ready'))).toBeTrue()
    await until(() => stage.of('nudge').length)
    expect(stage.nudge_?.yes).toBe('Got it')
    expect(startingWants(brain.me.apps).map((w) => w.text)).not.toContain('Learn guitar')
  })

  test('tabs appear while the plan is still coming', async () => {
    server.settings.speed = 8
    const { brain } = open()
    let early = 0
    brain.subscribe(() => {
      const n = brain.cur().ui.tabs.length
      if (n && !early) early = n
    })
    await brain.ask('Learn guitar', { tapped: true })
    await brain.ask('Never played', { tapped: true })
    await brain.ask('Acoustic', { tapped: true })
    expect(early).toBe(1)
    expect(brain.cur().ui.tabs.length).toBe(3)
  })

  test('a failed build gives the words back with a plain sentence', async () => {
    const { brain, stage } = open()
    await brain.ask('please fail')
    expect(brain.cur().ui.tabs).toEqual([])
    expect(brain.cur().sorry).toContain('I couldn’t finish')
    expect(brain.cur().talk).toEqual([])
    expect(stage.of('giveBack')).toEqual([['please fail']])
  })
})

describe('changing an app', () => {
  test('an edit applies and Undo restores exactly', async () => {
    const { brain, stage } = await guitar()
    const before = JSON.stringify(brain.cur().ui)
    const going = brain.ask('Make it bigger')
    expect(stage.out).toBeTrue()
    // They close the chat while it works, so the change is announced over the app.
    stage.out = false
    await going
    expect(brain.cur().ui.tabs[0]!.code).toContain('h1{font-size:64px}</style>')
    expect(last(brain).label).toBe('Changed Chords')
    expect(stage.toast_?.text).toBe('Changed Chords')
    stage.toast_!.action!()
    expect(JSON.stringify(brain.cur().ui)).toBe(before)
    expect(last(brain).undone).toBeTrue()
  })

  test('another screen, typed undo, and a restyle', async () => {
    const { brain } = await guitar()
    await brain.ask('Add a tune')
    expect(brain.cur().ui.tabs.map((t) => t.id)).toContain('twinkle')
    expect(last(brain).label).toBe('Added Twinkle')
    await brain.ask('undo')
    expect(brain.cur().ui.tabs.length).toBe(3)
    expect(last(brain).text).toBe('Undone: added Twinkle.')
    await brain.ask('make it dark')
    expect(last(brain).label).toBe('Switched to dark')
  })

  test('an edit that misses is tried once more', async () => {
    const { brain } = await guitar()
    server.asked.length = 0
    await brain.ask('please miss once')
    expect(screens().length).toBe(2)
    expect(screens()[1]!.body.brief).toContain('could not be applied')
    expect(last(brain).label).toBe('Changed Chords')
  })

  test('an edit that can’t be applied is reported without saying it changed', async () => {
    const { brain } = await guitar()
    const before = JSON.stringify(brain.cur().ui.tabs[0]!.code)
    server.asked.length = 0
    await brain.ask('please miss')
    expect(screens().length).toBe(2)
    expect(last(brain).text).toBe('I couldn’t change Chords. Try again.')
    expect(last(brain).label).toBeUndefined()
    expect(brain.cur().past).toEqual([])
    expect(JSON.stringify(brain.cur().ui.tabs[0]!.code)).toBe(before)
  })

  test('what inspect finds is sent back once', async () => {
    const { brain, stage } = await guitar()
    server.asked.length = 0
    stage.found = [['"Go" is only 20 by 20px.'], ['still small']]
    await brain.ask('Make it bigger')
    expect(screens().length).toBe(2)
    expect(screens()[1]!.body.brief).toContain('- "Go" is only 20 by 20px.')
    expect(brain.cur().ui.tabs[0]!.code!.split('h1{font-size:64px}').length).toBe(3)
    expect(brain.cur().ui.tabs[0]!.fixing).toBeFalse()
  })
})

describe('stopping and waiting', () => {
  test('Stop in a first build puts everything back', async () => {
    const { brain, stage } = open()
    await brain.ask('Learn guitar', { tapped: true })
    await brain.ask('Never played', { tapped: true })
    const was = { ask: brain.cur().ask, want: brain.cur().want, asked: brain.cur().asked, talk: talk(brain).length }
    server.settings.speed = 4
    const going = brain.ask('Acoustic')
    await until(() => brain.cur().ui.tabs.length)
    brain.stop()
    await going
    const a = brain.cur()
    expect(a.ui.tabs).toEqual([])
    expect(a.data).toEqual({})
    expect({ ask: a.ask, want: a.want, asked: a.asked, talk: a.talk.length }).toEqual(was)
    expect(a.job).toBeNull()
    expect(stage.of('giveBack')).toEqual([['Acoustic']])
  })

  test('Stop after an answer brings the choices back', async () => {
    const { brain } = await guitar()
    const ask = { text: 'Which one?', options: ['This', 'That'] }
    brain.cur().ask = ask
    server.settings.speed = 4
    const going = brain.ask('This', { tapped: true })
    expect(brain.cur().ask).toBeNull()
    brain.stop()
    await going
    expect(brain.cur().ask).toEqual(ask)
    setServer('http://127.0.0.1:1')
    await brain.ask('This', { tapped: true })
    expect(brain.cur().ask).toEqual(ask)
  })

  test('Stop in an edit puts everything back', async () => {
    const { brain, stage } = await guitar()
    const before = JSON.stringify(brain.cur().ui)
    server.settings.speed = 4
    const going = brain.ask('Make it bigger')
    await until(() => brain.cur().ui.tabs[0]!.making)
    brain.stop()
    await going
    expect(JSON.stringify(brain.cur().ui)).toBe(before)
    expect(last(brain).text).toBe('Stopped. Nothing changed.')
    expect(stage.of('giveBack')).toEqual([['Make it bigger']])
  })

  test('a message sent while busy waits and goes next', async () => {
    const { brain, stage } = await guitar()
    server.settings.speed = 20
    const going = brain.ask('Make it bigger')
    await brain.ask('make it dark')
    expect(last(brain).queued).toBeTrue()
    expect(stage.of('say').at(-1)).toEqual(['I’ll do that next'])
    await going
    await until(() => !brain.cur().job && brain.cur().ui.theme === 'dark')
    expect(talk(brain).some((m) => m.queued)).toBeFalse()
  })

  test('with the server down it says so and gives the words back', async () => {
    const { brain, stage } = await guitar()
    setServer('http://127.0.0.1:1')
    await brain.ask('Make it bigger')
    expect(last(brain).text).toBe('Elpis isn’t running on this Mac. Start it with bun tests/pretend.ts and send it again.')
    expect(stage.of('giveBack')).toEqual([['Make it bigger']])
    expect(brain.cur().job).toBeNull()
  })

  test('saved state from the middle of a build opens unlocked', async () => {
    const { brain, store } = open()
    await brain.ask('Learn guitar', { tapped: true })
    await brain.ask('Never played', { tapped: true })
    server.settings.speed = 4
    const going = brain.ask('Acoustic', { tapped: true })
    await until(() => brain.cur().ui.tabs.length)
    brain.flush()
    const again = open(new Map(store)).brain
    brain.stop()
    await going
    expect(again.cur().job).toBeNull()
    expect(again.cur().pending).toBeNull()
    expect(again.cur().ui.tabs).toEqual([])
    expect(again.cur().ask?.text).toBe('Which guitar will you be playing?')
  })

  test('Undo still works after the app is closed and opened, twice', async () => {
    const { brain, store } = await guitar()
    const before = structuredClone(brain.cur().ui)
    await brain.ask('make it dark')
    expect(brain.cur().ui.theme).toBe('dark')
    brain.flush()
    const once = open(store).brain
    once.cur().ideas = ['Another']
    once.go('tune')
    once.flush()
    const twice = open(store).brain
    expect(twice.cur().ui.theme).toBe('dark')
    twice.undo()
    expect(twice.cur().ui).toEqual(before)
  })

  test('what was open is open again', async () => {
    const { brain, store } = await guitar()
    brain.go('tune')
    brain.flush()
    const again = open(store).brain
    expect(again.cur().tab).toBe('tune')
    expect(again.cur().ui).toEqual(brain.cur().ui)
  })
})

describe('words are never lost', () => {
  test('sent while one screen is made again, they go next', async () => {
    const { brain } = await guitar()
    const t = brain.cur().ui.tabs[1]!
    delete t.code
    t.failed = true
    server.settings.speed = 20
    const going = brain.again(t.id)
    await brain.ask('make it dark')
    expect(last(brain).queued).toBeTrue()
    await going
    await until(() => !brain.cur().job && brain.cur().ui.theme === 'dark')
    expect(talk(brain).some((m) => m.queued)).toBeFalse()
  })

  test('what is half typed stays when the next request starts by itself', async () => {
    const { brain, stage } = await guitar()
    server.settings.speed = 20
    const going = brain.ask('Make it bigger')
    await brain.ask('make it dark')
    stage.words = 'and also'
    await going
    await until(() => !brain.cur().job && brain.cur().ui.theme === 'dark')
    expect(stage.words).toBe('and also')
  })

  test('a failure behind their back gives the words back when they return', async () => {
    const { brain, stage } = await guitar()
    brain.another()
    server.settings.speed = 20
    const going = brain.ask('please fail')
    await brain.ask('with big buttons')
    brain.focus(0)
    await going
    expect(stage.words).toBe('')
    expect(brain.me.apps[1]!.sorry).toContain('I couldn’t finish')
    brain.focus(1)
    expect(stage.words).toBe('please fail. with big buttons')
    expect(brain.cur().unsent).toBeNull()
  })

  test('two failures: the second waits until the first is sent again', async () => {
    const { brain, stage } = await guitar()
    server.settings.speed = 20
    const going = brain.ask('please miss')
    await brain.ask('please miss it too')
    await going
    await until(() => !brain.cur().job)
    stage.words = 'please fail'
    brain.cur().unsent = 'make it dark'
    await brain.ask('Make it bigger')
    expect(stage.words).toBe('make it dark')
    expect(brain.cur().unsent).toBeNull()
  })

  test('closing the app in the middle of a request gives them back', async () => {
    const first = open()
    server.settings.speed = 4
    const going = first.brain.ask('Learn guitar')
    await first.brain.ask('with big buttons')
    first.brain.flush()
    const again = open(new Map(first.store))
    first.brain.stop()
    await going
    again.brain.offer()
    expect(again.stage.words).toBe('Learn guitar. with big buttons')
    expect(again.brain.cur().talk).toEqual([])

    server.settings.speed = 200
    const made = await guitar()
    server.settings.speed = 4
    const change = made.brain.ask('Make it bigger')
    made.brain.flush()
    const after = open(new Map(made.store))
    made.brain.stop()
    await change
    after.brain.offer()
    expect(after.stage.words).toBe('Make it bigger')
    expect(last(after.brain).text).toBe('Stopped. Nothing changed.')
  })

  test('what was asked for after deleting goes to the app that comes next', async () => {
    const { brain, stage } = await guitar()
    server.settings.speed = 20
    const going = brain.ask('delete this app')
    await brain.ask('make a plant app next')
    await going
    expect(stage.words).toBe('make a plant app next')
  })

  test('a full field makes them wait', async () => {
    const { brain, stage } = await guitar()
    brain.another()
    brain.focus(0)
    brain.me.apps[1]!.unsent = 'from before'
    stage.words = 'half typed'
    brain.focus(1)
    expect(stage.words).toBe('half typed')
    expect(brain.cur().unsent).toBe('from before')
  })
})

describe('out of sight', () => {
  test('an app deleted behind their back leaves them where they are', async () => {
    const { brain, stage } = await guitar()
    server.settings.speed = 20
    const going = brain.ask('delete this app')
    brain.another()
    const here = brain.cur().id
    stage.calls.length = 0
    await going
    expect(brain.me.apps.length).toBe(1)
    expect(brain.cur().id).toBe(here)
    expect(stage.of('full')).toEqual([])
    expect(stage.of('focus')).toEqual([[0, true]])
  })
})

describe('deleting and starting over', () => {
  test('delete by asking, and bring back', async () => {
    const { brain, stage } = await guitar()
    const id = brain.cur().id
    await brain.ask('delete this app')
    expect(brain.cur().ui.tabs).toEqual([])
    expect(stage.toast_?.text).toBe('First Frets is deleted')
    stage.toast_!.action!()
    expect(brain.me.apps.length).toBe(1)
    expect(brain.cur().id).toBe(id)
    expect(brain.cur().ui.tabs.length).toBe(3)
    expect(last(brain).who).toBe('ai')
  })

  test('drop keeps the whole talk, and undo on the empty app brings it back', async () => {
    const { brain } = await guitar()
    const n = talk(brain).length
    brain.drop()
    expect(brain.undo()).toEqual({ label: 'deleted the app' })
    expect(talk(brain).length).toBe(n)
  })

  test('another app, and Start over can be taken back', async () => {
    const { brain, stage } = await guitar()
    brain.another()
    expect(brain.me.apps.length).toBe(2)
    expect(brain.me.cur).toBe(1)
    brain.startOver()
    expect(brain.me.apps.length).toBe(1)
    expect(brain.cur().ui.tabs).toEqual([])
    stage.toast_!.action!()
    expect(brain.me.apps.length).toBe(2)
  })
})

describe('messages from screens', () => {
  const front = async () => {
    const made = await guitar()
    const app = made.brain.cur(), tab = app.ui.tabs[0]!
    // The screen in front is the one that was finished first, which isn't always the first one.
    made.brain.go(tab.id)
    return { ...made, app, tab }
  }

  test('saved data is kept and passed on, unless it is too big', async () => {
    const { brain, stage, app, tab } = await front()
    brain.saved(app, tab, { mine: 1 })
    expect(app.data).toEqual({ mine: 1 })
    expect(stage.of('spread').at(-1)).toEqual(['chords'])
    brain.saved(app, tab, { mine: 'x'.repeat(300_000) })
    expect(app.data).toEqual({ mine: 1 })
    expect(stage.toast_?.text).toBe('First Frets is full, so that wasn’t saved')
    brain.saved(app, tab, [1])
    expect(app.data).toEqual({ mine: 1 })
  })

  test('the same thing three times asks once', async () => {
    const { brain, stage, app, tab } = await front()
    // The hello after a first app comes a moment later, and nothing is offered while it shows.
    await until(() => stage.of('nudge').length)
    stage.nudge_ = null
    for (let i = 0; i < 3; i++) brain.did(app, tab, 'Played "Em".')
    await until(() => stage.nudge_)
    expect(stage.nudge_!.text).toBe('“Played Em” three times running. Want one button for it?')
    stage.nudge_ = null
    brain.did(app, tab, 'Played "Em".')
    await Bun.sleep(600)
    expect(stage.of('nudge').filter(([, yes]) => yes === 'Yes, do it').length).toBe(1)
  })

  test('the tab opened most is offered the first place at the third time, once', async () => {
    const { brain, stage } = await front()
    for (let i = 0; i < 3; i++) {
      expect(stage.of('nudge').some(([, yes]) => yes === 'Put it first')).toBeFalse()
      brain.go('chords')
      brain.go('tune', true)
    }
    expect(stage.nudge_?.text).toBe('You open Tune the most. Put it first?')
    stage.nudge_!.apply()
    expect(brain.cur().ui.tabs[0]!.id).toBe('tune')
    expect(stage.toast_?.text).toBe('Tune is first now')
    stage.toast_!.action!()
    expect(brain.cur().ui.tabs[0]!.id).toBe('chords')
    brain.go('chords')
    stage.nudge_ = null
    brain.go('tune', true)
    expect(stage.nudge_).toBeNull()
  })

  test('a fix is not offered while something is being made, and says so', async () => {
    const { brain, app, tab } = await front()
    server.settings.speed = 20
    const going = brain.ask('make it dark')
    expect(brain.broke(app, tab, 'boom')).toBeFalse()
    await going
  })

  test('a broken screen is offered a fix once', async () => {
    const { brain, stage, app, tab } = await front()
    expect(brain.broke(app, tab, 'boom')).toBeTrue()
    expect(stage.nudge_?.yes).toBe('Fix it')
    stage.nudge_!.apply()
    stage.nudge_ = null
    await until(() => !app.job)
    expect(talk(brain).some((m) => m.text === 'Fix Chords')).toBeTrue()
    const offered = stage.of('nudge').length
    brain.broke(app, { ...tab }, 'boom')
    brain.broke(app, app.ui.tabs[1]!, 'from a screen behind')
    expect(stage.of('nudge').length).toBeLessThanOrEqual(offered + 1)
  })

  test('a dead screen is marked, and again() rebuilds it', async () => {
    const { brain, app, tab } = await front()
    brain.gone(app, tab)
    expect(tab.froze).toBeTrue()
    await brain.again(tab.id)
    expect(app.ui.tabs[0]!.froze).toBeFalse()
    expect(app.ui.tabs[0]!.code).toContain('h1{font-size:64px}')
    expect(app.job).toBeNull()
  })

  test('a dead screen stays shut when making it again fails or is stopped', async () => {
    const { brain, stage, app, tab } = await front()
    brain.gone(app, tab)
    tab.brief = 'please miss'
    await brain.again(tab.id)
    expect([tab.froze, tab.making, tab.failed]).toEqual([true, false, false])
    expect(stage.toast_?.text).toBe('I couldn’t make Chords. Try again.')
    const said = last(brain).text
    server.settings.speed = 4
    const going = brain.again(tab.id)
    expect(tab.froze).toBeFalse()
    brain.stop()
    await going
    expect([tab.froze, tab.making]).toEqual([true, false])
    expect(last(brain).text).toBe(said)
  })

  test('a failed screen can be made again', async () => {
    const { brain } = await guitar()
    const t = brain.cur().ui.tabs[1]!
    delete t.code
    t.failed = true
    await brain.again(t.id)
    expect(brain.cur().ui.tabs[1]!.code).toContain('<style')
    expect(brain.cur().ui.tabs[1]!.failed).toBeFalse()
  })
})
