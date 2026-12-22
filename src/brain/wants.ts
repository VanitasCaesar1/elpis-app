import type { App } from './types'

export interface Want { text: string; bg: string; fg: string }

const want = (text: string, bg: string, fg: string): Want => ({ text, bg, fg })
const OTHER = want('Something else', '#2F5BFF', '#FFFFFF')

export const WANTS: Want[] = [
  want('Learn guitar', '#D93420', '#FFFFFF'),
  want('Get stronger', '#FF9EC7', '#460A26'),
  want('Spend less', '#0B5D45', '#F1FFF6'),
  want('Cook at home', '#FFD23F', '#2A1D00'),
  OTHER,
  want('Sleep better', '#1B1464', '#DCE2FF'),
  want('Read every day', '#FF9A3D', '#331300'),
  want('Speak Spanish', '#D93420', '#FFFFFF'),
  want('Keep plants alive', '#9BE37B', '#0F2B06'),
]

/** The colours that bands of answers, and the page shown while the first screens are written, take turns in. */
export const PAINT: { bg: string; fg: string }[] = WANTS.map(({ bg, fg }) => ({ bg, fg }))

/** Four things to start from that no app of theirs is about yet, then the way to say anything else. */
export function startingWants(apps: App[]): Want[] {
  const used = new Set(apps.map((a) => a.want))
  return [...WANTS.filter((w) => w !== OTHER && !used.has(w.text)).slice(0, 4), OTHER]
}

/** The colour of the i-th answer; it moves on with each question so two in a row look different. */
export const answerPaint = (i: number, asked: number) => PAINT[(i + asked * 2) % 4]!

export const buildingPaint = (asked: number) => PAINT[asked % 4]!
