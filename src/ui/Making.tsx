import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { Glyph, Kit, Pit, Press, Words, type PitView } from 'app-kit'
import { brain, stage } from '../elpis'
import { parseIcon } from '../brain/icon'
import { coloursOf, tabOf } from '../brain/store'
import type { App, Tab } from '../brain/types'
import { PAINT } from '../brain/wants'
import { blocksOf, type Play } from '../stage/play'
import { huge, INK, isPale, paint, screen, u } from '../theme'
import { appsArt, sticker, stopArt } from './art'
import { Flood, type Spot } from './Flood'
import { Enter, FILL } from './hooks'

/** The colour a screen's ball fills with. A white screen would fill it with nothing. */
export const liquidOf = (app: App, tab: Tab) => {
  const { bg, fg, accent } = coloursOf(app, tab)
  return !isPale(bg) ? bg : !isPale(accent) ? accent : fg
}

/** Said while it thinks, once for every question it has had an answer to. */
const THINKING = ['Let me think', 'That helps', 'Putting it together']

/** The page behind Persona while the first screens are made: what is going on, in words. */
export function Making() {
  const play = stage.play
  return play && <Page key={play.id} play={play} />
}

function Page({ play }: { play: Play }) {
  const { app, bg, fg, end } = play
  const box = useRef<ViewRef>(null)
  // What was on it stays while it leaves, whatever becomes of the app.
  const last = useRef<{ name: string; tabs: Tab[]; asked: number }>({ name: '', tabs: [], asked: 0 })
  if (!end) last.current = { name: app.ui.name, tabs: [...app.ui.tabs], asked: app.asked }
  const { name, tabs, asked } = last.current
  const doing = useDoing(tabs, !!end)
  // Without motion the balls stand in a row above the head and never make room for the words.
  const isStill = stage.motion.reduces
  const { isHeld } = play
  // An app that is held up grows into place by itself. Otherwise the ball that is done pours over the screen.
  const open = end === 'open' && !isHeld ? tabOf(app, app.tab) : undefined
  const spot = useRef<Spot | null>(null)
  if (open && !spot.current) {
    const [x, y, width, height] = stage.pit?.placeOf(open.id) ?? []
    spot.current = height ? { x: x!, y: y!, width: width!, height } : { x: screen.width / 2, y: screen.height / 2, width: 1, height: 1 }
  }

  // It goes once the screen under it is ready to be seen, or at once when there is none.
  useEffect(() => {
    if (!end) return
    const view = box.current
    view?.animate(0.24, AnimationCurve.EaseOut, () => { view.opacity = 0 }).startAnimation(end === 'open' ? 0.62 : 0.1)
  }, [end])

  const next = app.talk.filter(m => m.queued).map(m => m.text).join('. ')
  return (
    <View ref={box} layout={FILL} isUserInteractionEnabled={!end}>
      <Flood from={play.from} colour={bg}>
        <View layout={{ paddingTop: u(screen.top + 12), paddingLeft: u(22), paddingRight: u(74) }}>
          {name === '' ? (
            <>
              <Enter key="thinking" delay={140}><Words {...huge(80)} ink={paint(fg)} heading>{THINKING[Math.min(asked, 2)]!}</Words></Enter>
              <Hint fg={fg} />
            </>
          ) : (
            <>
              {isHeld ? <Enter key="small" kind="fade"><Words {...huge(60)} ink={paint(fg)} lines={1} heading>{name}</Words></Enter>
                : <Enter key="name" kind="grow"><Words {...huge(isStill ? 84 : 100)} ink={paint(fg)} lines={2} heading>{name}</Words></Enter>}
              <Enter key="wait" kind="fade" delay={400} layout={{ marginTop: u(8) }}><Wait app={app} tabs={tabs} fg={fg} isOver={!!end} /></Enter>
              {doing && !isHeld && (
                <Enter key={Kit.isAssisted ? 'doing' : doing.id} layout={{ marginTop: u(18) }}>
                  <Words {...huge(isStill ? 34 : 40)} ink={paint(fg)} lines={2}>{doing.text}</Words>
                </Enter>
              )}
            </>
          )}
          {next !== '' && !isHeld && (
            <Enter key={next} layout={{ marginTop: u(10) }}>
              <Words size={u(17)} weight={600} leading={1.3} growth={1.35} ink={paint(fg)} lines={isStill ? 1 : 2}>{`Next: ${next}`}</Words>
            </Enter>
          )}
        </View>
        <View layout={{ position: 'absolute', right: u(14), top: u(screen.top + 8), gap: u(8) }}>
          <Round label="Stop" art={stopArt(bg)} colour={fg} onPress={() => brain.stop()} />
          {brain.me.apps.length > 1 && <Round label="My apps" art={appsArt(bg)} colour={fg} onPress={() => stage.open()} />}
        </View>
      </Flood>
      {open && spot.current && <Flood from={spot.current} colour={coloursOf(app, open).bg} isRound />}
    </View>
  )
}

function Round({ label, art, colour, onPress }: { label: string; art: ReturnType<typeof stopArt>; colour: string; onPress: () => void }) {
  return (
    <Press
      label={label} onPress={onPress} haptic="rigid" reach={u(4)}
      layout={{ width: u(46), height: u(46), alignItems: 'center', justifyContent: 'center' }}
      style={{ background: colour, cornerRadius: u(23), cornerCurve: 'circular' }}
    >
      <Glyph art={art} layout={{ width: u(24), height: u(24) }} />
    </Press>
  )
}

/** Someone's first time here doesn't know the words can be thrown. */
function Hint({ fg }: { fg: string }) {
  const [isUp, setIsUp] = useState(false)
  useEffect(() => {
    if (brain.me.apps.length > 1 || stage.motion.reduces || Kit.isAssisted) return
    const timer = setTimeout(() => setIsUp(!stage.hasPlayed), 1900)
    return () => clearTimeout(timer)
  }, [])
  if (!isUp || stage.hasPlayed) return null
  return (
    <Enter layout={{ marginTop: u(14) }}>
      <Words size={u(20)} weight={650} leading={1.25} growth={1.35} ink={paint(fg)} balanced>
        Throw your words around while you wait
      </Words>
    </Enter>
  )
}

/** How long there is to go, from what has been written rather than from a clock. */
function Wait({ app, tabs, fg, isOver }: { app: App; tabs: Tab[]; fg: string; isOver: boolean }) {
  const far = () => Math.max(0, ...tabs.filter(t => !t.failed).map(t => stage.levelOf(app, t)))
  const [level, setLevel] = useState(far)
  useEffect(() => {
    if (isOver) return
    const hear = () => setLevel(far())
    stage.filling.add(hear)
    return () => { stage.filling.delete(hear) }
  }, [tabs.length, isOver])
  const text = level < 0.35 ? 'First screen in about a minute' : level < 0.7 ? 'About half a minute to go' : 'Nearly there'
  return <Words size={u(17)} weight={600} leading={1.3} growth={1.35} ink={paint(fg)}>{text}</Words>
}

/** What is being done, taking turns between the screens, or for the ball that was touched. */
function useDoing(tabs: Tab[], isOver: boolean) {
  const [turn, setTurn] = useState(0)
  const at = stage.asked ? tabs.findIndex(t => t.id === stage.asked) : -1
  const count = tabs.length
  useEffect(() => {
    // VoiceOver would lose its place each time the words change.
    if (isOver || !count || Kit.isAssisted) return
    const timer = setInterval(() => {
      stage.asked = null
      setTurn(n => n + 1)
    }, 4600)
    return () => clearInterval(timer)
  }, [count > 0, isOver, stage.asked])
  const busy = tabs.filter(t => t.doing && !t.failed)
  const tab = at >= 0 ? tabs[at] : busy[turn % Math.max(1, busy.length)]
  // The ball it is about jumps as its turn comes. One that was touched has jumped already.
  useEffect(() => { if (turn && tab && at < 0 && !isOver) stage.point(tab.id) }, [turn])
  return tab ? { id: `${tab.id} ${at >= 0}`, text: tab.doing || `Making ${tab.name}` } : null
}

/** The words and the balls, in front of Persona. */
export function Toys() {
  const play = stage.play
  return play && <Heap key={play.id} play={play} />
}

const SIZE = 104
/** Small enough to fall past an app that is held up. */
const SMALL = 74

function Heap({ play }: { play: Play }) {
  const pit = useRef<PitView>(null)
  const { app, end } = play
  const here = useRef(new Map<string, Tab>())
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const later = (ms: number, act: (pit: PitView) => void) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      if (pit.current && !play.end) act(pit.current)
    }, ms)
    timers.current.add(timer)
  }
  const blocks = useMemo(() => blocksOf(app, text => Kit.wordsOf(text)), [])
  const left = useRef(blocks.map(b => b.id))

  useLayoutEffect(() => {
    const view = pit.current
    if (!view) return
    stage.pit = view
    if (stage.motion.views.hands) Kit.lift(stage.motion.views.hands, 3)
    Kit.lift(view, 3)
    return () => {
      if (stage.pit === view) stage.pit = null
      for (const timer of timers.current) clearTimeout(timer)
    }
  }, [])

  const { isHeld } = play
  useLayoutEffect(() => {
    const { motion } = stage, { size, top } = motion.standing(isHeld), p = motion.perch
    const view = pit.current
    if (!view || end) return
    // What was a ball is the app now.
    if (isHeld) view.burst(play.first!)
    view.stand(screen.width / 2, u(top), u(size))
    view.hold(u(p.left), u(p.top), isHeld ? u(p.width) : 0, u(p.height), u(SMALL))
    if (isHeld) left.current = []
  }, [isHeld])

  // Their words fall in as it starts, unless there are screens already.
  useLayoutEffect(() => {
    if (app.ui.tabs.length) return
    const newest = blocks.at(-1)?.said
    blocks.forEach((b, i) => {
      const { bg, fg } = colourFor(i + app.asked, play.bg)
      const long = b.text.length
      later(260 + i * 130, view => view.word(b.id, b.text, u((b.said === newest ? 50 : 38) * (long > 9 ? 0.8 : 1)), paint(bg), paint(fg)))
    })
  }, [])

  // Each screen of the plan turns one of them into its ball.
  useLayoutEffect(() => {
    if (end) return
    // One that didn't work, or that the plan no longer has, bursts.
    const isWanted = (tab: Tab) => app.ui.tabs.includes(tab) && !tab.failed
    for (const [id, tab] of [...here.current]) {
      if (isWanted(tab)) continue
      here.current.delete(id)
      pit.current?.burst(id)
    }
    let wait = here.current.size ? 0 : 200
    for (const tab of app.ui.tabs) {
      if (tab.failed || here.current.has(tab.id) || (isHeld && tab.id === play.first)) continue
      here.current.set(tab.id, tab)
      later(wait, view => {
        if (!isWanted(tab)) return
        const art = sticker(parseIcon(tab.icon, INK))
        view.ball(tab.id, tab.name, JSON.stringify(art.shapes), art.width, art.height, u(play.isHeld ? SMALL : SIZE), paint(liquidOf(app, tab)))
        view.fill(tab.id, stage.levelOf(app, tab))
      })
      wait += 340
    }
  })
  // The rest are used up as the screens get written, so there is always something happening.
  useEffect(() => {
    if (end) return
    let then = 0
    const hear = () => {
      const tabs = app.ui.tabs, now = performance.now()
      if (!tabs.length || !left.current.length || now - then < 1400) return
      const done = tabs.reduce((sum, t) => sum + stage.levelOf(app, t), 0) / tabs.length
      if (left.current.length <= blocks.length * (1 - (done - 0.1) / 0.6)) return
      then = now
      pit.current?.burst(left.current.shift()!)
    }
    stage.filling.add(hear)
    return () => { stage.filling.delete(hear) }
  }, [end])

  useLayoutEffect(() => {
    const view = pit.current
    if (!view || !end) return
    if (end === 'drain') { view.empty(); return }
    // The one that is done opens; the rest go to their places in the bar.
    const tabs = app.ui.tabs, w = 278 / tabs.length
    for (const b of blocks) view.burst(b.id)
    if (app.tab) view.send(app.tab, screen.width / 2, screen.height / 2, u(SIZE * 2.4))
    tabs.forEach((t, i) => {
      if (t.id !== app.tab) view.send(t.id, u(19 + (i + 0.5) * w), u(screen.tall - 82 - (screen.bottom > 0 ? 6 : 0) + 22), u(30))
    })
  }, [end])

  return (
    <Pit
      ref={pit} layout={{ position: 'absolute', left: 0, top: 0, width: screen.width, height: screen.height }}
      isUserInteractionEnabled={!end} still={stage.motion.reduces} paused={stage.isAway}
      onTap={id => stage.askAbout(id)} onHold={(x, y, isHeld) => stage.held(x, y, isHeld)} onBump={force => stage.bumped(force)}
    />
  )
}

/** Colours take turns, leaving out the one the page has. */
function colourFor(i: number, page: string) {
  const all = PAINT.filter((p, k) => p.bg !== page && PAINT.findIndex(q => q.bg === p.bg) === k)
  return all[i % all.length]!
}
