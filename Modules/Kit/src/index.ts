import { createElement, type Ref } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { BallView } from './BallView.nitro'
import { FieldView } from './FieldView.nitro'
import { GlyphView } from './GlyphView.nitro'
import { LooseView } from './LooseView.nitro'
import { PitView } from './PitView.nitro'
import { PressView } from './PressView.nitro'
import { WordsView } from './WordsView.nitro'

export { Kit } from './Kit.nitro'
export type { BallView, FieldView, GlyphView, LooseView, PitView, PressView, WordsView }

export interface LooseProps extends SharedViewProps {
  /** A soft shadow under it. */
  shade?: { opacity: number; blur: number; y: number }
  /** Points over which its top edge fades out. */
  fade?: number
}

export interface PressProps extends SharedViewProps {
  onPress?: () => void
  onDown?: (isDown: boolean) => void
  label?: string
  hint?: string
  role?: 'button' | 'none'
  selected?: boolean
  disabled?: boolean
  depth?: number
  slide?: number
  haptic?: 'light' | 'soft' | 'rigid' | 'select' | 'success' | 'warning'
  reach?: number
}

/** One shape of a drawing. Paint is `#RRGGBB`, or nothing for none. */
export interface Shape {
  d: string
  fill?: string | null
  stroke?: string | null
  strokeWidth?: number
  lineCap?: string
  lineJoin?: string
  opacity?: number
  fillOpacity?: number
  strokeOpacity?: number
  fillRule?: string
  dash?: number[] | null
  transform?: number[]
}

/** A drawing, and the size of the box it was drawn in. */
export interface Art { shapes: readonly Shape[]; width: number; height: number }

export interface GlyphProps extends SharedViewProps { art: Art }

export interface BallProps extends SharedViewProps {
  icon: Art
  /** 0xRRGGBBAA */
  colour: number
  level: number
  still?: boolean
}

export interface PitProps extends SharedViewProps {
  onTap?: (id: string) => void
  onHold?: (x: number, y: number, isHeld: boolean) => void
  onBump?: (force: number) => void
  still?: boolean
  paused?: boolean
}

interface NativeWordsProps extends SharedViewProps {
  text: string
  size: number
  weight?: number
  stretch?: number
  tracking?: number
  leading?: number
  /** 0xRRGGBBAA */
  ink: number
  align?: 'start' | 'center' | 'end'
  lines?: number
  balanced?: boolean
  tabular?: boolean
  growth?: number
  shrink?: number
  /** Set to false when a button around it already says it. */
  spoken?: boolean
  heading?: boolean
}

export interface WordsProps extends Omit<NativeWordsProps, 'text'> {
  children: string
  ref?: Ref<WordsView>
}

export interface FieldProps extends SharedViewProps {
  label: string
  placeholder?: string
  size: number
  weight?: number
  stretch?: number
  tracking?: number
  ink: number
  placeholderInk: number
  limit?: number
  returnKey?: 'send' | 'next' | 'done'
  name?: boolean
  onChange?: (text: string) => void
  onReturn?: () => void
  onFocus?: (isFocused: boolean) => void
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    Loose: { view: LooseView; props: LooseProps }
    Press: { view: PressView; props: PressProps }
    Glyph: { view: GlyphView; props: GlyphProps }
    Words: { view: WordsView; props: NativeWordsProps }
    Field: { view: FieldView; props: FieldProps }
    Ball: { view: BallView; props: BallProps }
    Pit: { view: PitView; props: PitProps }
  }
}

export const Loose = registerView('Loose', () => new LooseView(), {
  ...viewPropsSetters,
  shade: (view, shade) => { view.setShade(shade?.opacity ?? 0, shade?.blur ?? 0, shade?.y ?? 0) },
  fade: (view, fade) => { view.setFade(fade ?? 0) },
})

export const Press = registerView('Press', () => new PressView(), {
  ...viewPropsSetters,
  onPress: (view, onPress) => { view.setOnPress(onPress) },
  onDown: (view, onDown) => { view.setOnDown(onDown) },
  label: (view, label) => { view.label = label ?? '' },
  hint: (view, hint) => { view.hint = hint ?? '' },
  role: (view, role) => { view.role = role ?? 'button' },
  selected: (view, selected) => { view.isSelected = selected ?? false },
  disabled: (view, disabled) => { view.isDisabled = disabled ?? false },
  depth: (view, depth) => { view.depth = depth ?? 0.94 },
  slide: (view, slide) => { view.slide = slide ?? 0 },
  haptic: (view, haptic) => { view.haptic = haptic ?? '' },
  reach: (view, reach) => { view.reach = reach ?? 0 },
})

export const Glyph = registerView('Glyph', () => new GlyphView(), {
  ...viewPropsSetters,
  art: (view, art) => { if (art) view.setShapes(JSON.stringify(art.shapes), art.width, art.height) },
})

const NativeWords = registerView('Words', () => new WordsView(), {
  ...viewPropsSetters,
  text: (view, text) => { view.text = text ?? '' },
  size: (view, size) => { view.size = size ?? 17 },
  weight: (view, weight) => { view.weight = weight ?? 450 },
  stretch: (view, stretch) => { view.stretch = stretch ?? 100 },
  tracking: (view, tracking) => { view.tracking = tracking ?? 0 },
  leading: (view, leading) => { view.leading = leading ?? 1.35 },
  ink: (view, ink) => { view.ink = ink ?? 0xff },
  align: (view, align) => { view.align = align ?? 'start' },
  lines: (view, lines) => { view.lines = lines ?? 0 },
  balanced: (view, balanced) => { view.isBalanced = balanced ?? false },
  tabular: (view, tabular) => { view.isTabular = tabular ?? false },
  growth: (view, growth) => { view.growth = growth ?? 1 },
  shrink: (view, shrink) => { view.shrink = shrink ?? 1 },
  spoken: (view, spoken) => { view.isSpoken = spoken ?? true },
  heading: (view, heading) => { view.isHeading = heading ?? false },
})

/** Text in the app's own face. The renderer keeps strings inside a view for its own text, so they go in as a property. */
export function Words({ children, ...props }: WordsProps) {
  return createElement(NativeWords, { ...props, text: children })
}

export const Field = registerView('Field', () => new FieldView(), {
  ...viewPropsSetters,
  label: (view, label) => { view.label = label ?? '' },
  placeholder: (view, placeholder) => { view.placeholder = placeholder ?? '' },
  size: (view, size) => { view.size = size ?? 17 },
  weight: (view, weight) => { view.weight = weight ?? 500 },
  stretch: (view, stretch) => { view.stretch = stretch ?? 100 },
  tracking: (view, tracking) => { view.tracking = tracking ?? 0 },
  ink: (view, ink) => { view.ink = ink ?? 0xff },
  placeholderInk: (view, ink) => { view.placeholderInk = ink ?? 0xff },
  limit: (view, limit) => { view.limit = limit ?? 0 },
  returnKey: (view, key) => { view.returnKey = key ?? 'done' },
  name: (view, name) => { view.isName = name ?? false },
  onChange: (view, onChange) => { view.setOnChange(onChange) },
  onReturn: (view, onReturn) => { view.setOnReturn(onReturn) },
  onFocus: (view, onFocus) => { view.setOnFocus(onFocus) },
})

export const Ball = registerView('Ball', () => new BallView(), {
  ...viewPropsSetters,
  icon: (view, icon) => { if (icon) view.setIcon(JSON.stringify(icon.shapes), icon.width, icon.height) },
  colour: (view, colour) => { view.colour = colour ?? 0xff },
  level: (view, level) => { view.level = level ?? 0 },
  still: (view, still) => { view.isStill = still ?? false },
})

export const Pit = registerView('Pit', () => new PitView(), {
  ...viewPropsSetters,
  onTap: (view, onTap) => { view.setOnTap(onTap) },
  onHold: (view, onHold) => { view.setOnHold(onHold) },
  onBump: (view, onBump) => { view.setOnBump(onBump) },
  still: (view, still) => { view.isStill = still ?? false },
  paused: (view, paused) => { view.isPaused = paused ?? false },
})
