import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { Ball, Press, Words } from 'app-kit'
import { documentFor, Page, type PageMessage, type PageRef } from 'app-page'
import { brain, stage } from '../elpis'
import { coloursOf } from '../brain/store'
import type { App, Tab } from '../brain/types'
import { parseIcon } from '../brain/icon'
import { huge, INK, paint, u } from '../theme'
import { sticker } from './art'
import { Enter, FILL, useTint } from './hooks'
import { liquidOf } from './Making'

/** One running page. A screen that changes keeps the old one up until the new one can be seen. */
interface Layer { id: number; code: string | null }

const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

/** What a screen knows about the pages it runs. It outlives any one drawing of it. */
class Running {
  layers: Layer[] = []
  readonly pages = new Map<number, PageRef>()
  readonly loaded = new Set<number>()
  /** The page being shown. Everything newer is still loading. */
  shown = 0
  /** A draft that has enough in it to look at. */
  hasDraft = false
  /** All that has been written of it so far. */
  written = ''
  html = ''
  oops: string[] = []
  report: ((found: string[]) => void) | null = null
  hasBroken = false
  isSettled = false
  frozen: string | null = null
  /** What was being made, said until the first page of it can be seen. */
  doing: string | null = null
  nextId = 1
  /** iOS took the page's process away. It starts again when it is next looked at. */
  isLost = false
  startedAt = 0

  get live() { return this.layers.filter(l => l.code !== null).at(-1) }
  get draft() { return this.layers.find(l => l.code === null) }
}

/** `isSeen` when it is the one being used, `isShowing` when any of it is on the screen, small or whole. */
export function Screen({ app, tab, isOpen, isSeen, isShowing }: { app: App; tab: Tab; isOpen: boolean; isSeen: boolean; isShowing: boolean }) {
  const [, redraw] = useState(0)
  const draw = () => redraw(n => n + 1)
  const held = useRef<Running>(null)
  const run = (held.current ??= new Running())
  const root = useRef<ViewRef>(null)
  const colours = coloursOf(app, tab)
  const worn = JSON.stringify(colours)
  useTint(root, colours.bg)

  const isVisible = isShowing && !stage.isAway
  const latest = useRef({ app, tab, isSeen, isVisible })
  latest.current = { app, tab, isSeen, isVisible }

  /** Draws what has been written so far. */
  const sketch = () => {
    const text = run.written
    // Until the style is whole there is only unstyled text to show.
    if (latest.current.tab.code || !text.includes('</style>')) return
    run.html = text.replace(/^\s*```\w*\n/, '').replace(/<script[\s\S]*$/i, '').replace(/<[^>]*$/, '')
    const draft = run.draft
    if (!draft) {
      run.layers = [{ id: run.nextId++, code: null }, ...run.layers]
      draw()
    } else if (run.loaded.has(draft.id)) run.pages.get(draft.id)?.post({ t: 'draw', html: run.html })
  }
  useEffect(() => { if (isVisible) sketch() }, [isVisible])

  // New code gets a page of its own, under the one that is up.
  // The code that froze stays out while a new version is being written.
  if (tab.froze) run.frozen = tab.code ?? null
  if (tab.making) run.doing = tab.doing ?? null
  const code = tab.froze || (tab.making && tab.code === run.frozen) ? null : tab.code ?? null
  const isOver = !!tab.froze || (!tab.code && !!tab.failed && !tab.making)
  useLayoutEffect(() => {
    // Shut away, or given up on part way: what was up goes, so the words and the way on can be seen.
    if (isOver) {
      run.layers = []
      run.shown = 0
      run.hasDraft = run.isLost = false
      run.html = ''
      draw()
      return
    }
    if (code === null || run.live?.code === code) return
    run.layers = [...run.layers.filter(l => l.id === run.shown), { id: run.nextId++, code }]
    run.oops = []
    run.hasBroken = run.isSettled = run.isLost = false
    draw()
  }, [code, isOver])

  useLayoutEffect(() => {
    const isAlive = { yes: true }
    const detach = stage.attach(app, tab, {
      draft(text) {
        run.written = text
        // Nobody sees the others, and drawing them would slow down the one they do.
        if (latest.current.isVisible) sketch()
      },
      async inspect(wanted) {
        for (let i = 0; i < 100; i++) {
          if (!isAlive.yes) return []
          const live = run.live
          if (live?.code === wanted && run.loaded.has(live.id)) break
          await wait(50)
        }
        const live = run.live
        if (live?.code !== wanted || !run.loaded.has(live.id)) return []
        // Long enough for its script to have run and its first drawing to have settled.
        await wait(1100)
        const found = await Promise.race([
          new Promise<string[]>(done => {
            run.report = done
            run.pages.get(live.id)?.post({ t: 'check' })
          }),
          wait(1500).then((): string[] => []),
        ])
        run.report = null
        return [...new Set(run.oops.map(text => `Script error: ${text}`))].slice(0, 3).concat(found)
      },
      isUp: () => run.shown !== 0,
      tell(data) {
        const live = run.live
        if (live) run.pages.get(live.id)?.post({ t: 'data', data })
      },
    })
    return () => {
      isAlive.yes = false
      detach()
    }
  }, [app, tab.id])

  const live = run.live
  useEffect(() => { if (live) run.pages.get(live.id)?.post({ t: 'wear', colours }) }, [worn])
  useEffect(() => { if (live) run.pages.get(live.id)?.post({ t: 'seen', on: isSeen }) }, [isSeen, live?.id])
  // One being made is measured before it is shown, so it counts as on the screen.
  const isRunning = isShowing || !!tab.making
  useEffect(() => { for (const page of run.pages.values()) page.setPresence(isSeen, isRunning) }, [isSeen, isRunning, run.layers.length])
  useEffect(() => {
    if (!run.isLost || !isVisible || !live) return
    run.isLost = false
    load(live)
  }, [isVisible, live?.id])

  /** Offers to fix what broke, once, when the person is there to see it. One that broke while loading waits for that. */
  const offerFix = () => {
    const now = latest.current, text = run.oops.at(-1)
    if (text === undefined || run.hasBroken || !run.isSettled || !now.isSeen || now.tab.making) return
    run.hasBroken = brain.broke(now.app, now.tab, text)
  }
  useEffect(() => {
    if (!isSeen || tab.making) return
    const timer = setTimeout(offerFix, 600)
    return () => clearTimeout(timer)
  }, [isSeen, tab.making, !!app.job])

  const load = (layer: Layer) => {
    const now = latest.current
    run.loaded.delete(layer.id)
    run.isSettled = false
    run.startedAt = Date.now()
    run.pages.get(layer.id)?.load(documentFor({
      code: layer.code, colours: coloursOf(now.app, now.tab), data: now.app.data,
      person: brain.me.person,
    }))
  }

  // A page starts the moment it has a view to run in.
  const start = (layer: Layer) => (page: PageRef | null) => {
    if (!page) { run.pages.delete(layer.id); return }
    if (run.pages.get(layer.id)) return
    run.pages.set(layer.id, page)
    load(layer)
  }

  const gone = (layer: Layer) => (why: string) => {
    const now = latest.current
    if (layer.code === null) {
      // The next piece of the draft starts another.
      run.layers = run.layers.filter(l => l !== layer)
      if (run.shown === layer.id) run.shown = 0
      run.hasDraft = false
      draw()
      return
    }
    if (layer !== run.live) return
    // iOS takes the process of a page nobody is looking at when it needs the memory. That is not the page's
    // doing, so it starts again. One that dies as soon as it is up would do that for ever.
    if (why !== 'crashed') { brain.gone(now.app, now.tab); return }
    if (!now.isVisible) run.isLost = true
    else if (Date.now() - run.startedAt > 5000) load(layer)
    else brain.gone(now.app, now.tab)
  }

  const loaded = (layer: Layer) => () => {
    run.loaded.add(layer.id)
    if (layer.code === null) {
      if (run.html) run.pages.get(layer.id)?.post({ t: 'draw', html: run.html })
      return
    }
    if (layer !== run.live) return
    run.pages.get(layer.id)?.post({ t: 'seen', on: latest.current.isSeen })
    run.shown = layer.id
    run.hasDraft = false
    draw()
    setTimeout(() => {
      if (run.live !== layer) return
      if (run.layers.length > 1) {
        run.layers = [layer]
        draw()
      }
    }, 320)
    setTimeout(() => {
      if (run.live !== layer) return
      run.isSettled = true
      offerFix()
    }, 1500)
  }

  const heard = (layer: Layer) => (message: PageMessage) => {
    const now = latest.current
    if (message.t === 'touch') { stage.touched(message.x, message.y); return }
    if (layer.code === null) {
      if (message.t !== 'drawn') return
      if (!run.hasDraft) {
        run.hasDraft = true
        run.shown = layer.id
        draw()
      }
      stage.painted(now.app, now.tab)
      return
    }
    if (layer !== run.live) {
      // Still up and still being used while the page that replaces it loads underneath.
      if (layer.id !== run.shown || !['save', 'full', 'go', 'did'].includes(message.t)) return
    }
    switch (message.t) {
      case 'save':
        brain.saved(now.app, now.tab, message.data)
        if (layer !== run.live && run.live) run.pages.get(run.live.id)?.post({ t: 'data', data: now.app.data })
        break
      case 'full': brain.full(now.app, now.tab); break
      case 'go': brain.went(now.app, now.tab, message.id); break
      case 'did': brain.did(now.app, now.tab, message.label); break
      case 'checked': run.report?.(message.found); break
      case 'oops':
        run.oops.push(message.text)
        offerFix()
        break
    }
  }

  // Opening a tab fades it in over the one it replaces.
  const wasOpen = useRef(isOpen)
  useLayoutEffect(() => {
    const view = root.current
    if (!view) return
    if (isOpen && !wasOpen.current) {
      view.setHidden(false)
      view.opacity = 0
      view.animate(0.2, AnimationCurve.EaseOut, () => { view.opacity = 1 }).startAnimation()
    } else if (!isOpen) {
      // One still being made keeps running unseen, so it can be measured.
      view.opacity = 0
      view.setHidden(!tab.making)
    } else view.setHidden(false)
    wasOpen.current = isOpen
  }, [isOpen, tab.making])

  const isUp = run.shown !== 0 && !tab.froze
  // Only one thing is made at a time.
  const isBusy = !!app.job
  const text = tab.froze ? 'This one stopped answering'
    : tab.code || run.hasDraft ? (isUp ? null : run.doing)
    : tab.stopped ? 'Not made yet'
    : tab.failed ? 'That one didn’t work'
    : tab.doing ?? null
  return (
    <View ref={root} layout={FILL} isUserInteractionEnabled={isOpen}>
      {run.layers.map(layer => (
        <PageLayer
          key={layer.id} isShown={layer.id === run.shown} start={start(layer)}
          onMessage={heard(layer)} onLoaded={loaded(layer)}
          onGone={gone(layer)}
        />
      ))}
      {text !== null && !isUp && (
        <Enter key={text} layout={{ position: 'absolute', left: u(24), right: u(20), bottom: u(118) }}>
          {tab.making && !tab.code && isShowing && !stage.isPlaying && <Filling app={app} tab={tab} />}
          <Words {...huge(tab.making ? 58 : 70)} ink={paint(colours.fg)}>{text}</Words>
          {tab.froze && <Choice colours={colours} onPress={() => void brain.again(tab.id, app)} isWaiting={isBusy} isMain>Make it again</Choice>}
          {tab.froze && <Choice colours={colours} onPress={() => brain.openAnyway(tab.id, app)}>Open it anyway</Choice>}
          {!tab.froze && tab.failed && (
            <Choice colours={colours} onPress={() => void brain.again(tab.id, app)} isWaiting={isBusy} isMain>{tab.stopped ? 'Make it' : 'Try again'}</Choice>
          )}
        </Enter>
      )}
    </View>
  )
}

/** The ball this screen is, filling up as it is written. */
function Filling({ app, tab }: { app: App; tab: Tab }) {
  const [level, setLevel] = useState(() => stage.levelOf(app, tab))
  useEffect(() => {
    const hear = () => setLevel(stage.levelOf(app, tab))
    stage.filling.add(hear)
    return () => { stage.filling.delete(hear) }
  }, [app, tab.id])
  const icon = useMemo(() => sticker(parseIcon(tab.icon, INK)), [tab.icon])
  return <Ball icon={icon} colour={paint(liquidOf(app, tab))} level={level} still={stage.motion.reduces} layout={{ width: u(168), height: u(168), marginBottom: u(26) }} />
}

interface PageLayerProps {
  isShown: boolean
  start: (page: PageRef | null) => void
  onMessage: (message: PageMessage) => void
  onLoaded: () => void
  onGone: (why: string) => void
}

/** A page and its fade. It loads unseen and comes up once there is something to look at. */
function PageLayer({ isShown, start, ...events }: PageLayerProps) {
  const page = useRef<PageRef>(null)
  const box = useRef<ViewRef>(null)
  const wasShown = useRef(false)
  useLayoutEffect(() => {
    start(page.current)
    return () => start(null)
  }, [])
  useLayoutEffect(() => {
    const view = box.current
    if (!view) return
    // An older page stays put under the new one while that fades in, and goes with its view.
    if (!isShown) { if (!wasShown.current) view.opacity = 0.01; return }
    wasShown.current = true
    view.animate(0.24, AnimationCurve.EaseOut, () => { view.opacity = 1 }).startAnimation()
  }, [isShown])
  return (
    <View ref={box} layout={FILL} isUserInteractionEnabled={isShown}>
      <Page ref={page} layout={FILL} {...events} />
    </View>
  )
}

function Choice({ colours, onPress, isMain = false, isWaiting = false, children }: {
  colours: { bg: string; fg: string }; onPress: () => void; isMain?: boolean; isWaiting?: boolean; children: string
}) {
  return (
    <Press
      label={children} onPress={onPress} haptic="light" disabled={isWaiting}
      layout={{ height: u(56), marginTop: u(isMain ? 24 : 10), paddingHorizontal: u(24), alignSelf: 'flex-start', justifyContent: 'center', borderWidth: isMain ? 0 : u(3) }}
      style={{ opacity: isWaiting ? 0.4 : 1, background: isMain ? colours.fg : undefined, borderColor: colours.fg, cornerRadius: u(28), cornerCurve: 'circular' }}
    >
      <Words size={u(19)} weight={700} ink={paint(isMain ? colours.bg : colours.fg)} lines={1} spoken={false}>{children}</Words>
    </Press>
  )
}
