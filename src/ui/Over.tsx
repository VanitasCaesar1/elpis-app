import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { Kit, Loose, Press, Words, type LooseView } from 'app-kit'
import { stage } from '../elpis'
import { ONLY_WORD, type Notice } from '../stage/stage'
import { CHIP, paint, SAY, STAGE, SUN, SUN_INK, u } from '../theme'
import { Enter, FILL } from './hooks'

/** The one short message that can be up at a time, and its way out. */
export function Over() {
  const box = useRef<LooseView>(null)
  useLayoutEffect(() => {
    stage.motion.views.over = box.current
    if (box.current) Kit.lift(box.current, 4)
  }, [])
  const now = stage.notice
  // The last one stays drawn while it leaves.
  const [leaving, setLeaving] = useState<Notice | null>(null)
  const was = useRef<Notice | null>(null)
  useLayoutEffect(() => {
    if (was.current && was.current !== now) setLeaving(was.current)
    was.current = now
  }, [now])
  return (
    <Loose ref={box} layout={{ position: 'absolute', left: 0, top: 0, width: u(390), height: '100%' }}>
      {leaving && leaving !== now && <Leaving key={leaving.id} notice={leaving} onGone={() => setLeaving(old => (old === leaving ? null : old))} />}
      {now && <Note key={now.id} notice={now} />}
    </Loose>
  )
}

function Leaving({ notice, onGone }: { notice: Notice; onGone: () => void }) {
  const ref = useRef<ViewRef>(null)
  useEffect(() => {
    const view = ref.current
    view?.animate(0.15, AnimationCurve.EaseOut, () => {
      view.opacity = 0
      if (!stage.motion.reduces) view.setScale(0.96, 0.96, 1)
    }).startAnimation()
    const timer = setTimeout(onGone, 170)
    return () => clearTimeout(timer)
  }, [])
  return <View ref={ref} layout={FILL} isUserInteractionEnabled={false}><Note notice={notice} isStill /></View>
}

function Note({ notice, isStill = false }: { notice: Notice; isStill?: boolean }) {
  const act = () => {
    stage.dismiss()
    notice.act?.()
  }
  if (notice.kind === 'toast') {
    return (
      <Enter
        kind={isStill ? 'none' : 'rise'}
        layout={{ position: 'absolute', left: u(14), right: u(14), bottom: u(132), minHeight: u(56), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: u(12), paddingLeft: u(22), paddingRight: u(10), paddingVertical: u(4) }}
        style={{ background: STAGE, cornerRadius: u(28), cornerCurve: 'circular' }}
      >
        <Words size={u(16)} weight={600} leading={1.3} ink={paint(SAY)} lines={3} layout={{ flexShrink: 1, marginVertical: u(8) }}>{notice.text}</Words>
        {notice.word && (
          <Press label={notice.word} onPress={act} haptic="light" layout={{ height: u(46), justifyContent: 'center', paddingHorizontal: u(14) }}>
            <Words size={u(16)} weight={700} ink={paint(SUN)} lines={1} spoken={false}>{notice.word}</Words>
          </Press>
        )}
      </Enter>
    )
  }
  const isOnlyWord = notice.word === ONLY_WORD
  return (
    <Enter
      kind={isStill ? 'none' : 'grow'} layout={{ position: 'absolute', right: u(14), bottom: u(124), width: u(304), padding: u(22) }}
      style={{ background: STAGE, cornerRadius: u(30), cornerCurve: 'continuous' }}
    >
      <Words size={u(21)} weight={660} leading={1.2} ink={paint(SAY)} balanced>{notice.text}</Words>
      <View layout={{ flexDirection: 'row', gap: u(8), marginTop: u(18) }}>
        <Say text={notice.word ?? 'Yes'} onPress={act} isMain />
        {!isOnlyWord && <Say text="No thanks" onPress={() => stage.dismiss()} />}
      </View>
    </Enter>
  )
}

function Say({ text, onPress, isMain = false }: { text: string; onPress: () => void; isMain?: boolean }) {
  return (
    <Press label={text} onPress={onPress} haptic="light" layout={{ height: u(50), justifyContent: 'center', paddingHorizontal: u(19) }} style={{ background: isMain ? SUN : CHIP, cornerRadius: u(25), cornerCurve: 'circular' }}>
      <Words size={u(16)} weight={680} ink={paint(isMain ? SUN_INK : SAY)} lines={1} spoken={false}>{text}</Words>
    </Press>
  )
}
