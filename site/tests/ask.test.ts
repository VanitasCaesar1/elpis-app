import { expect, test } from 'bun:test'
import { placeFor } from '../src/parts/ask.ts'

test('what this page can turn into is recognised however it is asked', () => {
  const asked: Record<string, string[]> = {
    guitar: ['I want to learn guitar', 'guitar chords', 'Teach me to strum'],
    stadium: ['I want to run a 5K', 'run 5 k', 'I want to run', 'start running', 'couch to 5k', 'train for a marathon', 'go jogging before work'],
    floor: ['I want to speak Spanish', 'aprender español'],
    garden: ['Keep my basil alive', 'when to water my plants', 'a herb garden on the balcony'],
  }
  for (const [go, lines] of Object.entries(asked)) for (const line of lines) expect([line, placeFor(line)?.go]).toEqual([line, go])
})

test('anything else is not taken for one of them', () => {
  for (const line of ['Track how much water I drink', 'Help me run my shop', 'I run a book club', 'running a small business', 'Mexican recipes', 'plant-based dinners', 'plan my wedding', 'Track my sleep', '']) {
    expect([line, placeFor(line)?.go]).toEqual([line, undefined])
  }
})
