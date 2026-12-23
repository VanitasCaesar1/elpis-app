// What the page turns into. The colours and the apps are the ones Elpis made; `turns` is what she says she turns into.
import type { AppId, Pose } from '../phone/phone.ts'

export type WorldId = 'start' | 'guitar' | 'run' | 'spanish' | 'plants' | 'strum' | 'night' | 'lilac' | 'ink'
export type ThingName = 'pick' | 'plate' | 'leaf' | 'streamer' | 'bib' | 'block'
/** One kind of thing in the air: how many, how large, and what it is made of. */
export interface Thing { name: ThingName, many: number, size: number, colours: string[], finish: 'gloss' | 'glaze' | 'leaf' | 'paper' }

export interface World {
  bg: string
  fg: string
  /** What stands out on it, and the words on that. */
  pop: string
  on: string
  metal: string
  back: string
  /** What she says she turns into, and how wide each line is set so that it fills the column. */
  turns: [line: string, wide: number][]
  picture: string
  app: AppId | null
  pose: Pose | null
  things: Thing[]
}

export const WORLDS: Record<WorldId, World> = {
  start: {
    bg: '#FFD23F', fg: '#1D1407', pop: '#1D1407', on: '#FFD23F', metal: '#F2B705', back: '#FFC21A', turns: [['the app', 123], ['you need.', 96]], picture: 'start', app: null, pose: null,
    things: [{ name: 'block', many: 7, size: 0.17, colours: ['#DB3421', '#FF9DC5', '#0E5F43', '#2E5BFF', '#FFFFFF', '#FF7A2F'], finish: 'gloss' }],
  },
  guitar: {
    bg: '#5A1638', fg: '#FFEAF2', pop: '#5FE0C8', on: '#3A0A22', metal: '#C9657F', back: '#7A2049', turns: [['your guitar', 87], ['teacher.', 113]], picture: 'guitar', app: 'guitar', pose: { tab: 'chords', data: { chord: 'Em' } },
    things: [{ name: 'pick', many: 7, size: 0.16, colours: ['#5FE0C8', '#F58A1F', '#FFEAF2', '#E2506F', '#FFC861'], finish: 'gloss' }],
  },
  run: {
    bg: '#FF6F9C', fg: '#3A0820', pop: '#3A0820', on: '#FFE45C', metal: '#FF9DBB', back: '#F0437A', turns: [['your running', 74], ['coach.', 125]], picture: 'run', app: 'run', pose: { tab: 'run', data: { nextRun: 1, done: [], active: null } },
    things: [
      { name: 'bib', many: 1, size: 0.12, colours: ['#FFFFFF'], finish: 'paper' },
      { name: 'streamer', many: 6, size: 0.12, colours: ['#FFE45C', '#5B2BB5', '#CDF23C', '#FFFFFF', '#B79CFF'], finish: 'paper' },
    ],
  },
  spanish: {
    bg: '#1F45B5', fg: '#FFFFFF', pop: '#FFB5CF', on: '#17246B', metal: '#7C9BEB', back: '#2F5BDC', turns: [['your Spanish', 70], ['tutor.', 125]], picture: 'spanish', app: 'spanish', pose: { tab: 'say' },
    things: [{ name: 'plate', many: 2, size: 0.17, colours: ['#62D2CA', '#FF8F61'], finish: 'glaze' }],
  },
  plants: {
    bg: '#14532D', fg: '#F2FFE9', pop: '#FF9A5C', on: '#3A1605', metal: '#6FAE5C', back: '#1E6B3C', turns: [['your plant', 94], ['sitter.', 125]], picture: 'plants', app: 'plants', pose: { tab: 'water' },
    things: [
      { name: 'leaf', many: 7, size: 0.18, colours: ['#4F9F43', '#7CC64E', '#A8DC6B', '#3B8A3A'], finish: 'leaf' },
    ],
  },
  strum: {
    bg: '#F58A1F', fg: '#2B0F05', pop: '#5A1030', on: '#FFE2C2', metal: '#F0A050', back: '#D96A0A', turns: [['your guitar', 87], ['teacher.', 113]], picture: 'strum', app: 'guitar', pose: { tab: 'strum' },
    things: [{ name: 'pick', many: 7, size: 0.16, colours: ['#5A1030', '#FFE2C2', '#DB3421', '#006568'], finish: 'gloss' }],
  },
  night: {
    bg: '#141C5E', fg: '#F1F2FF', pop: '#FFD65C', on: '#1A1505', metal: '#6B78D8', back: '#2539A6', turns: [['a song', 125], ['teacher.', 113]], picture: 'night', app: 'guitar', pose: { tab: 'twinkle', undo: 'strum' },
    things: [{ name: 'pick', many: 7, size: 0.15, colours: ['#FFD65C', '#F1F2FF', '#7C8CFF', '#5FE0C8'], finish: 'gloss' }],
  },
  lilac: { bg: '#CBB5FF', fg: '#23123F', pop: '#4B1FA8', on: '#FFFFFF', metal: '#B79CFF', back: '#9C7BF0', turns: [], picture: 'start', app: null, pose: null, things: [] },
  // Where there is only reading to do.
  ink: { bg: '#1D1407', fg: '#FFE9A6', pop: '#FFD23F', on: '#1D1407', metal: '#F2B705', back: '#FFC21A', turns: [], picture: 'start', app: null, pose: null, things: [] },
}

/** A stop's own colours. */
export function colour(el: HTMLElement, world: WorldId) {
  const { bg, fg, pop, on } = WORLDS[world]
  for (const [k, v] of Object.entries({ bg, fg, pop, on })) el.style.setProperty(`--${k}0`, v)
}
