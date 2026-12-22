import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  GestureRecognizerState, PanGestureRecognizer, ScrollView, ScrollViewContent, View, type ScrollViewRef, type ViewRef,
} from 'nitro-ui-renderer'
import { Kit, Loose, Press, Words, type LooseView } from 'app-kit'
import { brain, stage } from '../elpis'
import { isBlank } from '../brain/store'
import type { App, Message } from '../brain/types'
import { SIDE } from '../stage/motion'
import { CHIP, HUSH, paint, SAY, screen, u } from '../theme'
import { Enter, idOf } from './hooks'

/** The chat behind the small app, the name under it, and what could be asked next. */
export function Chat() {
  const a = brain.cur()
  const thread = useRef<LooseView>(null), scroll = useRef<LooseView>(null), grab = useRef<LooseView>(null)
  const below = useRef<LooseView>(null), ideas = useRef<LooseView>(null)
  useLayoutEffect(() => {
    Object.assign(stage.motion.views, {
      thread: thread.current, scroll: scroll.current, grab: grab.current, below: below.current, ideas: ideas.current,
    })
  }, [])
  const isOut = stage.isOut(), list = stage.showsIdeas && !isBlank(a) && !a.job ? a.ideas : []
  return (
    <>
      <Loose ref={below} isUserInteractionEnabled={isOut && stage.motion.size.to >= stage.motion.open - 0.02}>
        <View layout={{ width: u(390 - 2 * SIDE), height: u(46), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Enter key={a.id} kind="fade" layout={{ flexShrink: 1 }}>
            <Words size={u(30)} weight={850} stretch={70} tracking={-0.01} leading={1.1} ink={paint(SAY)} lines={1} shrink={0.7} heading>
              {a.ui.name || 'New app'}
            </Words>
          </Enter>
          {!isBlank(a) && (
            <Press label="New app" onPress={() => brain.another()} haptic="light" reach={u(8)} layout={{ height: u(44), justifyContent: 'center', paddingLeft: u(12) }}>
              <Words size={u(17)} weight={660} ink={paint(HUSH)} lines={1} spoken={false}>New app</Words>
            </Press>
          )}
        </View>
      </Loose>
      <Loose ref={thread} fade={u(14)} isUserInteractionEnabled={isOut}>
        <Loose ref={scroll}><Thread key={a.id} app={a} /></Loose>
      </Loose>
      <Grab view={grab} />
      <Loose ref={ideas} isUserInteractionEnabled={isOut && list.length > 0}><Ideas list={list} /></Loose>
    </>
  )
}

function Thread({ app }: { app: App }) {
  const scroll = useRef<ScrollViewRef>(null)
  const newest = useRef<ViewRef>(null)
  const wasHere = useRef(false)
  const list = app.talk.filter(m => m.text || m.live)
  // The answers go under their question, even when something was said after it.
  const asking = [...list].reverse().find(m => m.who === 'ai' && m.text === app.ask?.text) ?? list.filter(m => !m.queued).at(-1)
  const lastLabel = app.past.at(-1)?.label
  const lastChange = [...list].reverse().find(m => m.label && !m.undone)
  const canAnswer = !!app.ask && !app.job && !isBlank(app)

  useLayoutEffect(() => {
    const view = scroll.current
    if (!view) return
    Kit.tame(view)
    stage.scroll = view
    wasHere.current = true
    return () => { if (stage.scroll === view) stage.scroll = null }
  }, [])
  // Any update can hand the newest place to another message.
  useLayoutEffect(() => { stage.newest = newest.current })
  useLayoutEffect(() => {
    // Answers to choose from need more room than the usual glance at the chat gives.
    const view = newest.current
    if (canAnswer && view && stage.isOut() && view.getFrame().height > u(196)) stage.settleAt(stage.motion.whole)
  }, [list.length, canAnswer])

  return (
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false} layout={{ flex: 0, width: screen.width, height: screen.height }}>
      <ScrollViewContent layout={{ width: screen.width, minHeight: screen.height, justifyContent: 'flex-end', gap: u(16), paddingHorizontal: u(24), paddingTop: u(14), paddingBottom: u(8) }}>
        {list.map((m, i) => (
          <Enter
            key={idOf(m)} kind={wasHere.current ? 'rise' : 'none'} {...(i === list.length - 1 ? { ref: newest } : {})}
            layout={m.who === 'me' ? { alignSelf: 'flex-end', maxWidth: '84%' } : { alignSelf: 'stretch' }}
          >
            {m.who === 'me' ? <Mine message={m} /> : (
              <Theirs
                message={m} app={app} canUndo={m === lastChange && m.label === lastLabel && !app.job}
                answers={m === asking && canAnswer ? app.ask!.options : null}
              />
            )}
          </Enter>
        ))}
      </ScrollViewContent>
    </ScrollView>
  )
}

const TALK = { size: 18, weight: 450, leading: 1.36, growth: 1.35 }

function Mine({ message }: { message: Message }) {
  const isWaiting = !!message.queued
  return (
    <View layout={{ paddingHorizontal: u(17), paddingVertical: u(10) }} style={{ opacity: isWaiting ? 0.55 : 1, background: CHIP, cornerRadius: u(22), cornerCurve: 'circular' }}>
      <View layout={{ position: 'absolute', right: 0, bottom: 0, width: u(26), height: u(22) }} style={{ background: CHIP, cornerRadius: u(7) }} />
      <Words {...TALK} size={u(TALK.size)} ink={paint(SAY)}>{message.text}</Words>
    </View>
  )
}

function Theirs({ message, app, canUndo, answers }: { message: Message; app: App; canUndo: boolean; answers: string[] | null }) {
  const words = message.live || message.text
  return (
    <>
      <Enter key={message.live ? words : 'said'} kind={message.live ? 'fade' : 'none'}>
        <Words {...TALK} size={u(TALK.size)} ink={paint(message.live ? HUSH : SAY)}>{words}</Words>
      </Enter>
      {message.label && !message.live && (
        <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: u(12), minHeight: u(44) }}>
          <Words size={u(16)} weight={450} growth={1.3} ink={paint(HUSH)} layout={{ flexShrink: 1 }}>
            {message.undone ? `${message.label} (undone)` : message.label}
          </Words>
          {canUndo && (
            <Press label={`Undo: ${message.label}`} haptic="light" reach={u(6)} onPress={() => { if (brain.undo(app)) stage.react('surprised') }} layout={{ height: u(44), justifyContent: 'center', paddingHorizontal: u(4) }}>
              <Words size={u(16)} weight={660} ink={paint(SAY)} lines={1} spoken={false}>Undo</Words>
            </Press>
          )}
        </View>
      )}
      {answers && (
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: u(8), marginTop: u(12) }}>
          {answers.map((text, i) => (
            <Enter key={text} delay={i * 40}><Chip text={text} onPress={() => void brain.ask(text, { tapped: true })} /></Enter>
          ))}
        </View>
      )}
    </>
  )
}

function Chip({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Press label={text} onPress={onPress} haptic="light" layout={{ minHeight: u(46), justifyContent: 'center', paddingHorizontal: u(18), paddingVertical: u(8) }} style={{ background: CHIP, cornerRadius: u(23), cornerCurve: 'circular' }}>
      <Words size={u(18)} weight={600} leading={1.25} ink={paint(SAY)} spoken={false}>{text}</Words>
    </Press>
  )
}

function Ideas({ list }: { list: string[] }) {
  const scroll = useRef<ScrollViewRef>(null)
  useLayoutEffect(() => { if (scroll.current) Kit.tame(scroll.current) }, [list.length > 0])
  if (!list.length) return null
  return (
    <ScrollView key={list.join()} ref={scroll} contentInsetAdjustmentBehavior="never" showsHorizontalScrollIndicator={false} layout={{ flex: 0, width: screen.width, height: u(46), flexDirection: 'row' }}>
      <ScrollViewContent layout={{ flexDirection: 'row', flexShrink: 0, gap: u(8), paddingLeft: u(116), paddingRight: u(14), height: u(46) }}>
        {list.map((text, i) => (
          <Enter key={text} delay={i * 50 + 180} layout={{ flexShrink: 0 }}>
            <Chip text={text} onPress={() => void brain.ask(text, { tapped: true })} />
          </Enter>
        ))}
      </ScrollViewContent>
    </ScrollView>
  )
}

/** The handle under the small app. Drag it for more or less chat, or press it to switch. */
function Grab({ view }: { view: { current: LooseView | null } }) {
  const pan = useMemo(() => {
    const g = new PanGestureRecognizer()
    let from = 1
    g.onPan = (g, on) => {
      const root = on.parent?.parent ?? on
      if (g.state === GestureRecognizerState.Began) {
        from = stage.motion.size.x
        stage.field?.blur()
      }
      else if (g.state === GestureRecognizerState.Changed) stage.motion.resize(from, g.translation(root).y)
      else if (g.state === GestureRecognizerState.Ended) stage.drop(g.velocity(root).y)
      else if (g.state !== GestureRecognizerState.Possible) stage.drop(0)
    }
    return [g]
  }, [])
  const isWhole = stage.motion.size.to === stage.motion.whole
  return (
    <Loose ref={view} isUserInteractionEnabled={stage.isOut()}>
      <Press
        label={isWhole ? 'Shrink the chat' : 'Show the whole chat'} depth={0.9} haptic="light" reach={u(8)} gestureRecognizers={pan}
        onPress={() => stage.settleAt(isWhole ? stage.motion.peek : stage.motion.whole)}
        layout={{ width: screen.width, height: u(30), alignItems: 'center', justifyContent: 'center' }}
      >
        <View layout={{ width: u(40), height: u(5) }} style={{ background: '#57536A', cornerRadius: u(2.5) }} />
      </Press>
    </Loose>
  )
}
