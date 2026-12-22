import { useMemo, useRef } from 'react'
import { TapGestureRecognizer, View } from 'nitro-ui-renderer'
import { Press, Words, type PressView } from 'app-kit'
import { brain, stage } from '../elpis'
import type { App } from '../brain/types'
import { answerPaint, startingWants, type Want } from '../brain/wants'
import { huge, INK, paint, PAPER, screen, u } from '../theme'
import { Enter, FILL } from './hooks'

const OTHER = 'Something else'

/** The page before it is an app: words big enough to touch, in the colours of what they could become. */
export function Wants({ app }: { app: App }) {
  // A tap beside the choices puts the keyboard away.
  const away = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = () => stage.field?.blur()
    return [tap]
  }, [])
  const isFirst = brain.me.apps.length === 1, person = brain.me.person
  // What went wrong is the headline. Under the usual question it looked as if nothing had been said.
  const title = app.ask ? app.ask.text
    : app.sorry ? app.sorry
    : !isFirst ? 'What should this one be?'
    : person ? `${person}, what do you keep meaning to do?` : 'What do you keep meaning to do?'
  const list: Want[] = app.ask
    ? app.ask.options.map((text, i) => ({ text, ...answerPaint(i, app.asked) }))
    : startingWants(brain.me.apps)
  return (
    <View key={title} layout={{ ...FILL, paddingTop: u(screen.top + 8), paddingBottom: u(96) }} style={{ background: PAPER }}>
      <Enter layout={{ paddingHorizontal: u(22), paddingBottom: u(app.ask && app.sorry ? 10 : 20) }} gestureRecognizers={away}>
        <Words {...huge(app.ask ? 66 : app.sorry ? 46 : 58)} ink={paint(INK)} lines={4} heading>{title}</Words>
      </Enter>
      {app.ask && app.sorry !== null && (
        <Enter layout={{ paddingHorizontal: u(22), paddingBottom: u(16) }}>
          <Words size={u(18)} weight={600} ink={paint(INK)} balanced>{app.sorry}</Words>
        </Enter>
      )}
      <View layout={{ flex: 1 }}>
        {list.map((want, i) => <Band key={want.text} app={app} want={want} index={i} isLast={i === list.length - 1} isQuestion={!!app.ask} />)}
      </View>
    </View>
  )
}

function Band({ app, want, index, isLast, isQuestion }: { app: App; want: Want; index: number; isLast: boolean; isQuestion: boolean }) {
  const band = useRef<PressView>(null)
  const pick = () => {
    if (!isQuestion && want.text === OTHER) { stage.field?.focus(); return }
    const from = band.current?.getFrameInWindow()
    stage.picked = from ? { app: app.id, ...from, bg: want.bg, fg: want.fg } : null
    stage.field?.blur()
    void brain.ask(want.text, { tapped: true })
  }
  return (
    <Enter delay={index * 45 + 60} layout={{ flex: isLast ? 1.35 : 1 }}>
      <Press
        ref={band} label={want.text} onPress={pick} depth={1} slide={u(22)} haptic="soft"
        layout={{ flex: 1, justifyContent: 'center', paddingHorizontal: u(22), paddingBottom: isLast ? u(26) : 0 }}
        style={{ background: want.bg }}
      >
        <View layout={{ position: 'absolute', left: -u(24), top: 0, bottom: 0, width: u(24.5) }} style={{ background: want.bg }} />
        <Words {...huge(46)} ink={paint(want.fg)} lines={2} spoken={false}>{want.text}</Words>
      </Press>
    </Enter>
  )
}
