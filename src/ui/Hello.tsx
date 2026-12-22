import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { Field, Glyph, Loose, Press, Words, type FieldView, type LooseView, type PressView } from 'app-kit'
import { stage } from '../elpis'
import { huge, INK, paint, PAPER, screen, SUN, SUN_INK, u } from '../theme'
import { backArt } from './art'
import { Flood, type Spot } from './Flood'
import { Enter, FILL, useHush } from './hooks'

/** The first minute: who this is, then what to call you. The face stands under both. */
export function Hello() {
  const page = stage.hello
  const [isUp, setIsUp] = useState(page >= 0)
  const box = useRef<ViewRef>(null), first = useRef<ViewRef>(null)
  const last = useRef(page)
  if (page >= 0) last.current = page
  useEffect(() => {
    if (page >= 0) { setIsUp(true); return }
    if (!isUp) return
    const view = box.current
    view?.animate(0.24, AnimationCurve.EaseOut, () => { view.opacity = 0 }).startAnimation()
    const timer = setTimeout(() => setIsUp(false), 250)
    return () => clearTimeout(timer)
  }, [page])
  useHush(first, page !== 0)
  if (!isUp && page < 0) return null
  return (
    <View ref={box} layout={FILL} isUserInteractionEnabled={page >= 0}>
      <View ref={first} layout={FILL} style={{ background: PAPER }}>
        <Enter layout={{ position: 'absolute', left: u(24), right: u(16), top: u(screen.top + 12) }}>
          <Words {...huge(92)} ink={paint(INK)} heading>I turn into the app you need</Words>
        </Enter>
      </View>
      {last.current === 1 && <Asks key="asks" from={stage.poured} />}
    </View>
  )
}

function Asks({ from }: { from: Spot | null }) {
  const field = useRef<FieldView>(null)
  useLayoutEffect(() => { if (stage.name) field.current?.setText(stage.name) }, [])
  useEffect(() => {
    // The page finishes arriving before the keyboard starts to.
    const timer = setTimeout(() => field.current?.focus(), 380)
    return () => clearTimeout(timer)
  }, [])
  return (
    <Flood from={from} colour={SUN}>
      <Press
        label="Back" reach={u(6)} onPress={() => stage.greet(0)}
        layout={{ position: 'absolute', left: u(12), top: u(screen.top), width: u(44), height: u(44), alignItems: 'center', justifyContent: 'center' }}
      >
        <Glyph art={backArt(SUN_INK)} layout={{ width: u(26), height: u(26) }} />
      </Press>
      <View layout={{ position: 'absolute', left: u(24), right: u(16), top: u(screen.top + 50) }}>
        <Enter delay={80}><Words {...huge(78)} ink={paint(SUN_INK)} heading>What should I call you?</Words></Enter>
        <Enter delay={140} layout={{ marginTop: u(12), marginRight: u(8) }}>
          <Field
            ref={field} label="Your first name" placeholder="Name" name limit={14} returnKey="next" {...NAME} size={u(68)}
            ink={paint(SUN_INK)} placeholderInk={paint(SUN_INK, 0.42)} onChange={text => stage.setName(text)}
            onReturn={() => { if (stage.name.trim()) stage.meet(stage.name) }}
            onFocus={on => stage.motion.setTyping(on)} layout={{ height: u(74) }}
          />
          <View layout={{ height: u(4), marginTop: u(2) }} style={{ background: SUN_INK, cornerRadius: u(2) }} />
        </Enter>
      </View>
    </Flood>
  )
}

/** The buttons of the first pages. They stand in front of the face, and rise with the keyboard. */
export function Hands() {
  const page = stage.hello
  const box = useRef<LooseView>(null)
  useLayoutEffect(() => { stage.motion.views.hands = box.current }, [])
  const start = useRef<PressView>(null)
  const hasName = stage.name.trim().length > 0
  return (
    <Loose ref={box} layout={{ width: screen.width, height: screen.height }}>
      {page === 0 && (
        <Enter key="start" delay={260} layout={{ position: 'absolute', right: u(20), bottom: u(30) }}>
          <Press
            ref={start} label="Start" haptic="soft"
            onPress={() => { stage.poured = start.current?.getFrameInWindow() ?? null; stage.greet(1) }}
            layout={{ height: u(64), justifyContent: 'center', paddingHorizontal: u(34) }}
            style={{ background: SUN, cornerRadius: u(32), cornerCurve: 'circular' }}
          >
            <Words size={u(22)} weight={740} ink={paint(SUN_INK)} lines={1} spoken={false}>Start</Words>
          </Press>
        </Enter>
      )}
      {page === 1 && (
        <Enter key="skip" kind="fade" delay={240} layout={{ position: 'absolute', left: u(8), bottom: u(18) }}>
          <Press label="Skip" onPress={() => stage.meet('')} layout={{ height: u(60), justifyContent: 'center', paddingHorizontal: u(18) }}>
            <Words size={u(19)} weight={700} ink={paint(SUN_INK)} lines={1} spoken={false}>Skip</Words>
          </Press>
        </Enter>
      )}
      {page === 1 && hasName && (
        <Enter key="next" kind="grow" layout={{ position: 'absolute', right: u(16), bottom: u(18) }}>
          <Press
            label="Next" haptic="soft" onPress={() => stage.meet(stage.name)}
            layout={{ height: u(60), justifyContent: 'center', paddingHorizontal: u(28) }}
            style={{ background: SUN_INK, cornerRadius: u(30), cornerCurve: 'circular' }}
          >
            <Words size={u(20)} weight={740} ink={paint(SUN)} lines={1} spoken={false}>Next</Words>
          </Press>
        </Enter>
      )}
    </Loose>
  )
}

const NAME = { weight: 900, stretch: 62, tracking: -0.02 }
