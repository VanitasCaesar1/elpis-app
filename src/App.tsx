import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  Appearance, GestureRecognizerState, PanGestureRecognizer, useRootContext, useSafeAreaInsets, View, type ViewRef,
} from 'nitro-ui-renderer'
import { Kit, Loose, type LooseView } from 'app-kit'
import { brain, stage } from './elpis'
import { coloursOf, isBlank, tabOf } from './brain/store'
import { clearOf, isDark, paint, screen, SHADE, STAGE } from './theme'
import { Card } from './ui/Card'
import { Chat } from './ui/Chat'
import { Dock } from './ui/Dock'
import { Hands, Hello } from './ui/Hello'
import { useBrain, useStage } from './ui/hooks'
import { Making, Toys } from './ui/Making'
import { Over } from './ui/Over'

/** Drags the small apps: down to go in, up for more chat, sideways to the next one. */
function makeDrag() {
  const pan = new PanGestureRecognizer()
  pan.maximumNumberOfTouches = 1
  let isSideways = false, size = 1, which = 0
  pan.gestureRecognizerShouldBegin = () => stage.isOut()
  pan.onPan = (g, view) => {
    const { motion } = stage
    switch (g.state) {
      case GestureRecognizerState.Began: {
        const v = g.velocity(view), t = g.translation(view)
        isSideways = Math.abs(v.x) + Math.abs(t.x) > Math.abs(v.y) + Math.abs(t.y)
        size = motion.size.x
        which = motion.which.x
        stage.field?.blur()
        break
      }
      case GestureRecognizerState.Changed:
        if (isSideways) motion.slide(which, g.translation(view).x)
        else motion.resize(size, g.translation(view).y)
        break
      case GestureRecognizerState.Ended:
        if (isSideways) stage.dropSideways(which, g.velocity(view).x)
        else stage.drop(g.velocity(view).y)
        break
      case GestureRecognizerState.Cancelled:
      case GestureRecognizerState.Failed:
        if (isSideways) stage.dropSideways(which, 0)
        else stage.drop(0)
        break
    }
  }
  return pan
}

export function App() {
  useBrain()
  useStage()
  const { motion } = stage
  const root = useRef<ViewRef>(null), row = useRef<ViewRef>(null), shadow = useRef<LooseView>(null)
  const controller = useRootContext()
  const insets = useSafeAreaInsets()
  clearOf(insets)
  const drag = useMemo(() => [makeDrag()], [])

  useLayoutEffect(() => { Object.assign(motion.views, { root: root.current, shadow: shadow.current }) }, [])
  // An app that is held up is in front of the page behind Persona, and Persona and the toys are in front of it.
  const isHeld = !!stage.play?.isHeld
  useLayoutEffect(() => { if (row.current) Kit.lift(row.current, isHeld ? 1 : 0) }, [isHeld])
  // React may have drawn over what the springs had set, so they have the last word on every update.
  useLayoutEffect(() => { motion.place() })

  useEffect(() => {
    const thoughts = brain.subscribe(() => stage.thought())
    const keyboard = controller.addOnKeyboardInsetChangedListener(inset => motion.setKeyboard(inset))
    Kit.setOnReducesMotion(reduces => stage.setReduces(reduces))
    stage.thought()
    brain.offer()
    return () => {
      thoughts()
      keyboard.remove()
      Kit.setOnReducesMotion(undefined)
      motion.stop()
    }
  }, [])

  const app = brain.cur(), isOut = stage.isOut()
  const isLight = !isOut && (stage.hello >= 0 || !isDark(stage.play && !stage.play.end ? stage.play.bg
    : isBlank(app) ? '#FFFFFF'
    : coloursOf(app, tabOf(app, app.tab)).bg))
  useLayoutEffect(() => {
    Appearance.setColorScheme(isLight ? 'light' : 'dark')
    Kit.setClock(isLight)
  }, [isLight])

  return (
    <View ref={root} layout={{ flex: 1, overflow: 'hidden' }} style={{ background: paint(STAGE) }}>
      <View ref={row} layout={{ position: 'absolute', left: 0, top: 0, width: screen.width, height: screen.height }} gestureRecognizers={drag}>
        <Loose ref={shadow} shade={SHADE} isUserInteractionEnabled={false} />
        {brain.me.apps.map((a, i) => <Card key={a.id} app={a} index={i} />)}
      </View>
      <Chat />
      <Making />
      <Hello />
      <Dock />
      <Toys />
      <Hands />
      <Over />
    </View>
  )
}
