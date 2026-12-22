import { useLayoutEffect, useMemo, useRef } from 'react'
import { GestureRecognizerState, PanGestureRecognizer, View, type ViewRef } from 'nitro-ui-renderer'
import { Field, Glyph, Kit, Loose, Press, type FieldView, type LooseView, type PressView } from 'app-kit'
import { Face, type FaceRef } from 'app-face'
import { brain, stage } from '../elpis'
import { isBlank } from '../brain/store'
import { INK, paint, PAPER, SHADE, u } from '../theme'
import { FILL } from './hooks'
import { sendArt, stopArt } from './art'

/** Pulls the app up into the chat, or pushes the chat away, at the finger's own pace. */
function makePull() {
  const pan = new PanGestureRecognizer()
  let start = { from: 0, size: 1, rest: 1 }, q = 0
  pan.maximumNumberOfTouches = 1
  pan.gestureRecognizerShouldBegin = (g, view) => {
    // While an app is being made, a finger that misses what it wanted to throw lands on the face.
    if (stage.hello >= 0 || stage.isPlaying) return false
    const v = g.velocity(view), isOut = stage.isOut()
    if (isBlank(brain.cur())) {
      // There is no app to pull, but the keyboard can be pushed away.
      if (v.y > Math.abs(v.x)) stage.field?.blur()
      return false
    }
    return Math.abs(v.y) > Math.abs(v.x) && (isOut ? v.y > 0 : v.y < 0)
  }
  pan.onPan = (g, view) => {
    const root = view.parent ?? view
    switch (g.state) {
      case GestureRecognizerState.Began:
        start = stage.beginPull()
        q = start.from
        break
      case GestureRecognizerState.Changed:
        q = stage.motion.pull(start.from, start.size, g.translation(root).y)
        break
      case GestureRecognizerState.Ended:
        stage.endPull(q, g.velocity(root).y, start)
        break
      case GestureRecognizerState.Cancelled:
      case GestureRecognizerState.Failed:
        stage.endPull(start.from, 0, start)
        break
    }
  }
  return pan
}

export function Dock() {
  const a = brain.cur(), isBusy = !!a.job, isOut = stage.isOut(), blank = isBlank(a)
  const hasWords = stage.words.trim().length > 0
  const views = stage.motion.views
  const dock = useRef<LooseView>(null), warmClip = useRef<LooseView>(null), warm = useRef<ViewRef>(null), say = useRef<ViewRef>(null)
  const facePress = useRef<PressView>(null), face = useRef<FaceRef>(null), field = useRef<FieldView>(null)
  useLayoutEffect(() => {
    Object.assign(views, {
      dock: dock.current, warmClip: warmClip.current, warm: warm.current, say: say.current,
      facePress: facePress.current, face: face.current,
    })
    stage.field = field.current
    for (const view of [dock.current, facePress.current]) if (view) Kit.lift(view, 2)
  }, [])
  const dockPull = useMemo(() => [makePull()], []), facePull = useMemo(() => [makePull()], [])
  const isStill = stage.motion.reduces
  // While it works the button stops it, unless there are words waiting to be sent next.
  const stops = isBusy && !hasWords
  const art = useMemo(() => (stops ? stopArt(PAPER) : sendArt(isBusy || hasWords ? PAPER : '#75707F')), [stops, isBusy, hasWords])
  return (
    <>
      <Loose ref={dock} style={{ background: PAPER }} shade={SHADE} gestureRecognizers={dockPull}>
        <Loose ref={warmClip}>
          <View
            ref={warm} layout={{ position: 'absolute', left: 0, top: 0, width: u(362), height: u(58) }}
            style={{ background: { type: 'linear-gradient', colors: ['#FF9A4A', '#FFB27A', '#FFC9D6', '#FFC9D600'], locations: [0, 0.45, 0.78, 1], start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } } }}
          />
        </Loose>
        <View
          ref={say}
          layout={{ position: 'absolute', left: u(102), top: 0, width: u(253), height: u(58), flexDirection: 'row', alignItems: 'center', gap: u(6) }}
        >
          <Field
            ref={field} label="Message" size={u(17)} weight={500} ink={paint(INK)} placeholderInk={paint('#5A5565')} limit={600} returnKey="send"
            placeholder={blank ? (a.ask ? 'Or say it your way' : 'Say what you need') : 'Change anything'}
            onChange={text => stage.type(text)} onReturn={() => stage.send()}
            onFocus={on => stage.motion.setTyping(on)}
            layout={{ flex: 1, height: u(48) }}
          />
          <Press
            label={stops ? 'Stop' : 'Send'} disabled={!isBusy && !hasWords} reach={u(4)} haptic={stops ? 'rigid' : undefined}
            onPress={() => (stops ? brain.stop() : stage.send())}
            layout={{ width: u(44), height: u(44), alignItems: 'center', justifyContent: 'center' }}
            style={{ background: isBusy || hasWords ? INK : '#E4E1EA', cornerRadius: u(22), cornerCurve: 'circular' }}
          >
            <Glyph art={art} layout={{ width: u(22), height: u(22) }} />
          </Press>
        </View>
      </Loose>
      <Press
        ref={facePress} depth={1} reach={u(4)} gestureRecognizers={facePull} isUserInteractionEnabled={stage.hello < 0}
        label={stage.isPlaying ? 'Persona' : isOut ? 'Close chat' : !blank ? 'Open chat' : brain.me.apps.length > 1 ? 'Show my apps' : 'Say what you need'} role={stage.hello < 0 ? 'button' : 'none'}
        onDown={down => stage.motion.go(stage.motion.press, down ? 1 : 0)} onPress={() => stage.tapFace()}
        layout={FILL}
      >
        <Face ref={face} mood={stage.mood} still={isStill} layout={FILL} isUserInteractionEnabled={false} />
      </Press>
    </>
  )
}
