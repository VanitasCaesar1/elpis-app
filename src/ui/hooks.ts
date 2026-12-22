import { createElement, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { AnimationCurve, View, type ViewProps, type ViewRef, type ViewSpec } from 'nitro-ui-renderer'
import { Kit } from 'app-kit'
import { brain, stage } from '../elpis'
import { paint, u } from '../theme'

/** Draws again when the apps change. */
export const useBrain = () => useSyncExternalStore(brain.subscribe, brain.version)
/** Draws again when the stage does something. */
export const useStage = () => useSyncExternalStore(stage.subscribe, stage.getVersion)

export const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const

export interface EnterProps extends Omit<ViewProps, 'ref'> {
  ref?: RefObject<ViewRef | null>
  /** `rise` for words and rows, `grow` for things that pop up from the corner, `fade` for the rest, `none` to just be there. */
  kind?: 'rise' | 'grow' | 'fade' | 'none'
  /** Milliseconds to wait, to let a list arrive one after another. */
  delay?: number
  children?: ReactNode
}

/** A view that arrives rather than appears. Only its first drawing moves. */
export function Enter({ kind = 'rise', delay = 0, ref: given, ...props }: EnterProps) {
  const own = useRef<ViewRef>(null)
  const ref = given ?? own
  useLayoutEffect(() => {
    const view = ref.current
    if (!view || kind === 'none') return
    const isStill = stage.motion.reduces
    view.opacity = 0
    if (!isStill && kind === 'rise') view.setTranslation(0, u(22), 0)
    if (!isStill && kind === 'grow') view.setScale(0.5, 0.5, 1)
    const after = isStill ? 0 : delay / 1000
    if (isStill || kind === 'fade') {
      view.animate(isStill ? 0.18 : 0.22, AnimationCurve.EaseOut, () => { view.opacity = 1 }).startAnimation(after)
      return
    }
    view.animate(0.16, AnimationCurve.EaseOut, () => { view.opacity = 1 }).startAnimation(after)
    view.animateSpring(0.48, kind === 'grow' ? 0.72 : 0.86, () => {
      view.setTranslation(0, 0, 0)
      view.setScale(1, 1, 1)
    }).startAnimation(after)
  }, [])
  return createElement(View, { ...props, ref })
}

/** Moves a view's colour to the new one instead of switching it. */
export function useTint(ref: { current: ViewSpec | null }, hex: string) {
  const isFirst = useRef(true)
  useLayoutEffect(() => {
    const view = ref.current
    if (!view) return
    const colour = paint(hex)
    if (isFirst.current) {
      isFirst.current = false
      view.setBackgroundColor(colour)
    } else view.animate(0.3, AnimationCurve.EaseInOut, () => view.setBackgroundColor(colour)).startAnimation()
  }, [hex])
}

/** Keeps VoiceOver out of something that can be seen but not used. */
export function useHush(ref: { current: ViewSpec | null }, isHushed: boolean) {
  useLayoutEffect(() => { if (ref.current) Kit.hush(ref.current, isHushed) }, [isHushed])
}

const ids = new WeakMap<object, string>()
let last = 0
/** A key for something that has no name of its own. */
export function idOf(thing: object) {
  let id = ids.get(thing)
  if (!id) ids.set(thing, (id = String(++last)))
  return id
}
