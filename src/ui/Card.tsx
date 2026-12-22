import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { View, type ViewRef } from 'nitro-ui-renderer'
import { Loose, Press, Words, type LooseView } from 'app-kit'
import { brain, stage } from '../elpis'
import { coloursOf, isBlank, tabOf } from '../brain/store'
import type { App } from '../brain/types'
import { buildingPaint } from '../brain/wants'
import { huge, paint, PAPER, SHADE, screen, u } from '../theme'
import { FILL, useHush, useTint } from './hooks'
import { Screen } from './Screen'
import { TabBar } from './TabBar'
import { Wants } from './Wants'

/** One of the person's apps, whole: its screens, its tab bar and, when it is small, the way back in. */
export function Card({ app, index }: { app: App; index: number }) {
  const card = useRef<LooseView>(null), tabs = useRef<LooseView>(null), clip = useRef<LooseView>(null)
  const inside = useRef<ViewRef>(null), pages = useRef<ViewRef>(null)
  const isCurrent = index === brain.me.cur, isOut = stage.isOut(), blank = isBlank(app)
  const isNear = Math.abs(index - brain.me.cur) < 2

  useLayoutEffect(() => {
    const held = stage.cardOf(app)
    Object.assign(held, { card: card.current, tabs: tabs.current, tabsClip: clip.current, tabsInside: inside.current })
    return () => { stage.cards.delete(app.id) }
  }, [app.id])
  useTint(card, blank ? PAPER : coloursOf(app, tabOf(app, app.tab)).bg)

  const isAsleep = isOut || !isCurrent || stage.hello >= 0 || stage.isPlaying
  useHush(pages, isAsleep)
  useHush(tabs, isAsleep)

  // A screen starts when it is first looked at, or first made, and keeps its place until the app is far away.
  const started = useRef(new Set<string>())
  if (!isNear) started.current.clear()
  for (const t of app.ui.tabs) if (t.making || (isNear && t.id === app.tab)) started.current.add(t.id)
  // The others start by themselves once the app is in use, one at a time, so that opening one shows it at once.
  const [early, setEarly] = useState<string[]>([])
  const next = isCurrent && !isOut && !stage.isAway && !app.job ? app.ui.tabs.find(t => t.code && !t.froze && !started.current.has(t.id) && !early.includes(t.id))?.id : undefined
  useEffect(() => {
    if (!next) return
    const timer = setTimeout(() => setEarly(ids => [...ids, next]), 900)
    return () => clearTimeout(timer)
  }, [next])
  useEffect(() => { if (!isCurrent) setEarly([]) }, [isCurrent])

  const name = app.ui.name || 'the new app'
  return (
    <Loose ref={card} layout={{ position: 'absolute', left: 0, top: 0, width: screen.width, height: screen.height }}>
      <View ref={pages} layout={FILL} isUserInteractionEnabled={!isOut && isCurrent}>
        {app.ui.tabs.map(t => (started.current.has(t.id) || early.includes(t.id)) && (
          <Screen key={t.id} app={app} tab={t} isOpen={t.id === app.tab} isSeen={isCurrent && !isOut && !stage.isAway && t.id === app.tab} isShowing={(isCurrent || isOut) && t.id === app.tab} />
        ))}
        {blank && stage.hello < 0 && (app.job ? <Busy app={app} /> : <Wants app={app} />)}
      </View>
      <Loose ref={tabs} style={{ background: PAPER }} shade={SHADE} isUserInteractionEnabled={!isOut && isCurrent}>
        <Loose ref={clip}>
          <View ref={inside} layout={{ position: 'absolute', left: 0, top: 0, width: u(288), height: u(66) }}>
            {!blank && <TabBar app={app} />}
          </View>
        </Loose>
      </Loose>
      {isOut && (
        <Press
          label={isCurrent ? `Back to ${app.ui.name || 'the app'}` : `Open ${name}`} depth={1} layout={FILL} haptic="light"
          onPress={() => (isCurrent ? stage.full() : stage.goTo(index))}
        />
      )}
    </Loose>
  )
}

/** An app that is still being thought about, seen from the chat. */
function Busy({ app }: { app: App }) {
  const { bg, fg } = stage.play?.app === app ? stage.play : stage.pickedFor(app) ?? buildingPaint(app.asked)
  return (
    <View layout={{ ...FILL, paddingTop: u(screen.top + 14), paddingHorizontal: u(22) }} style={{ background: bg }}>
      <Words {...huge(80)} ink={paint(fg)}>{app.want ?? 'Let me think'}</Words>
    </View>
  )
}
