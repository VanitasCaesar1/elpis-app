import { useLayoutEffect, useMemo, useRef } from 'react'
import { View, type ViewRef } from 'nitro-ui-renderer'
import { Glyph, Loose, Press, Words, type LooseView } from 'app-kit'
import { brain, stage } from '../elpis'
import { parseIcon } from '../brain/icon'
import type { App, Tab } from '../brain/types'
import { advance, Spring } from '../stage/spring'
import { GLIDE, INK, paint, u } from '../theme'

const INSIDE = 278, PAD = 5

/** tabcn's sliding capsule. Its two ends move at their own speeds, so it stretches towards the tab it is going to. */
class Glide {
  view: LooseView | null = null
  private readonly left = new Spring(0, 0.4)
  private readonly right = new Spring(0, 0.4)
  private isPlaced = false

  to(index: number, count: number) {
    const w = INSIDE / count
    const from = index * w, until = (index + 1) * w
    if (!this.isPlaced || stage.motion.reduces) {
      this.left.set(from)
      this.right.set(until)
      this.isPlaced = true
      this.draw()
      return
    }
    // The end in front leads and the one behind catches up.
    const isRight = from + until > this.left.to + this.right.to
    this.left.setPace(isRight ? 0.44 : 0.27)
    this.right.setPace(isRight ? 0.27 : 0.44)
    this.left.to = from
    this.right.to = until
    stage.motion.join(this.step)
  }

  private readonly step = (dt: number) => {
    advance([this.left, this.right], dt)
    const isDone = [this.left.rest(), this.right.rest()].every(Boolean)
    this.draw()
    return !isDone
  }

  private draw() {
    this.view?.pose(u(PAD + this.left.x), u(PAD), u(Math.max(8, this.right.x - this.left.x)), u(56), 1, u(28), 1)
  }

  stop() { stage.motion.leave(this.step) }
}

export function TabBar({ app }: { app: App }) {
  const glide = useMemo(() => new Glide(), [])
  const capsule = useRef<LooseView>(null)
  const tabs = app.ui.tabs
  const at = Math.max(0, tabs.findIndex(t => t.id === app.tab))
  const wasEmpty = useRef(true)
  useLayoutEffect(() => {
    glide.view = capsule.current
    if (tabs.length) glide.to(at, tabs.length)
  }, [at, tabs.length])
  useLayoutEffect(() => { wasEmpty.current = false; return () => glide.stop() }, [])
  return (
    <>
      <Loose ref={capsule} style={{ background: GLIDE }} />
      {tabs.map((tab, i) => (
        <TabButton key={tab.id} app={app} tab={tab} index={i} count={tabs.length} isNew={!wasEmpty.current} />
      ))}
    </>
  )
}

function TabButton({ app, tab, index, count, isNew }: { app: App; tab: Tab; index: number; count: number; isNew: boolean }) {
  const isOpen = tab.id === app.tab
  const w = INSIDE / count
  const place = useRef<ViewRef>(null)
  const icon = useRef<ViewRef>(null)
  const was = useRef<number | null>(null)
  const art = useMemo(() => ({ shapes: parseIcon(tab.icon, INK), width: 32, height: 30 }), [tab.icon])

  // Tabs that make room for another, or change places, slide there.
  useLayoutEffect(() => {
    const view = place.current
    if (!view) return
    const x = u(PAD + index * w)
    if (was.current === null) {
      view.setTranslation(x, 0, 0)
      if (isNew && !stage.motion.reduces) {
        view.setScale(0.5, 0.5, 1)
        view.opacity = 0
        view.animateSpring(0.5, 0.7, () => { view.setScale(1, 1, 1); view.opacity = 1 }).startAnimation()
      }
    } else if (was.current !== x) {
      if (stage.motion.reduces) view.setTranslation(x, 0, 0)
      else view.animateSpring(0.44, 0.88, () => view.setTranslation(x, 0, 0)).startAnimation()
    }
    was.current = x
  }, [index, w])

  const isMaking = !!tab.making && !tab.code
  const isFirst = useRef(true)
  useLayoutEffect(() => {
    const view = icon.current
    if (!view) return
    const size = isOpen ? 1.12 : 1, opacity = isMaking ? 0.35 : 1
    if (isFirst.current || stage.motion.reduces) {
      isFirst.current = false
      view.setScale(size, size, 1)
      view.opacity = opacity
    } else view.animateSpring(0.4, 0.55, () => { view.setScale(size, size, 1); view.opacity = opacity }).startAnimation()
  }, [isOpen, isMaking])

  return (
    <View ref={place} layout={{ position: 'absolute', left: 0, top: u(PAD), width: u(w), height: u(56) }}>
      <Press
        label={tab.name} hint={isMaking ? 'Still being made' : undefined} selected={isOpen} haptic="select" depth={0.92} reach={u(5)}
        onPress={() => brain.go(tab.id, true)}
        layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: u(3) }}
      >
        <View ref={icon} layout={{ width: u(30), height: u(28) }}><Glyph art={art} layout={{ flex: 1 }} /></View>
        <Words size={u(12)} weight={660} stretch={78} leading={1.25} ink={paint(INK)} lines={1} align="center" shrink={0.84} spoken={false}>{tab.name}</Words>
      </Press>
    </View>
  )
}
