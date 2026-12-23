import { describe, expect, test } from 'bun:test'
import { parseMessage } from '../../Modules/Page/src/messages.ts'
import APPS from '../src/phone/apps.json'
import { applied, change, offers, read, start, undone, type ChangeId, type State } from '../src/phone/changes.ts'
import { project } from '../src/phone/homography.ts'

const guitar = APPS.guitar, run = APPS.run

const make = (state: State, id: ChangeId, tab?: string) => applied(state, change(guitar, state, id, tab)!.look)

describe('messages from a screen', () => {
  test('only the fields a message should have get through', () => {
    expect(parseMessage('{"t":"touch","x":3,"y":4,"extra":1}')).toEqual({ t: 'touch', x: 3, y: 4 })
    expect(parseMessage('{"t":"go","id":"tune"}')).toEqual({ t: 'go', id: 'tune' })
  })

  test('anything else is dropped', () => {
    for (const bad of ['', 'x', 'null', '[]', '{"t":"wear"}', '{"t":"go","id":"../x"}', '{"t":"touch","x":"3","y":4}', '{"t":"save","data":[]}']) {
      expect(parseMessage(bad)).toBeNull()
    }
  })
})

describe('typed words', () => {
  test('ask for the prepared changes', () => {
    expect(read(guitar, 'Make it dark')).toEqual({ id: 'dark' })
    expect(read(guitar, 'can it be LIGHTER please')).toEqual({ id: 'light' })
    for (const words of ['make it less dark', 'too dark', 'turn off dark mode', 'dark mode off', 'no dark mode', 'not so dark', 'don’t make it dark', 'brighter']) expect(read(guitar, words)).toEqual({ id: 'light' })
    for (const words of ['no, make it dark', 'why not make it dark', 'it’s not dark enough', 'night mode', 'too bright', 'turn light mode off']) expect(read(guitar, words)).toEqual({ id: 'dark' })
    expect(read(guitar, 'undo that')).toEqual({ id: 'undo' })
    for (const words of ['twinkle', 'teach me a song', 'add a tune', 'another tune']) expect(read(guitar, words)).toEqual({ id: 'twinkle' })
  })

  test('“first” moves the tab that is named, not Twinkle', () => {
    expect(read(guitar, 'put Tune first')).toEqual({ id: 'first', tab: 'tune' })
    expect(read(guitar, 'move strum to the front')).toEqual({ id: 'first', tab: 'strum' })
    expect(read(guitar, 'put it first')).toEqual({ id: 'first' })
  })

  test('anything else is nothing', () => {
    for (const words of ['make me a sandwich', 'add a metronome', 'highlight the chords', 'open Tune', '']) expect(read(guitar, words)).toBeNull()
    expect(read(run, 'teach me a song')).toBeNull()
  })
})

describe('changes', () => {
  test('three are offered for the guitar and two elsewhere', () => {
    expect(offers(guitar, start(guitar)).map(c => c.words)).toEqual(['Make it dark', 'Put Tune first', 'Add Twinkle Twinkle'])
    expect(offers(run, start(run)).map(c => c.words)).toEqual(['Make it dark', 'Put Loosen first'])
  })

  test('Twinkle goes where the recording put it and is only offered once', () => {
    const state = make(start(guitar), 'twinkle')
    expect(state.order).toEqual(['chords', 'strum', 'twinkle', 'tune'])
    expect(change(guitar, state, 'twinkle')).toBeNull()
    expect(change(run, start(run), 'twinkle')).toBeNull()
  })

  test('what is already so is not a change', () => {
    expect(change(guitar, start(guitar), 'light')).toBeNull()
    expect(change(guitar, start(guitar), 'first', 'chords')).toBeNull()
  })

  test('Twinkle can be asked for first, before it is there', () => {
    expect(change(guitar, start(guitar), 'first', 'twinkle')).toMatchObject({ done: 'Twinkle is first now', open: 'twinkle', look: { order: ['twinkle', 'chords', 'strum', 'tune'] } })
    expect(change(run, start(run), 'first', 'twinkle')).toBeNull()
  })

  test('undo goes back one change at a time', () => {
    const a = make(start(guitar), 'first')
    const b = make(a, 'dark')
    const c = make(b, 'twinkle')
    expect(undone(c)).toEqual(b)
    expect(undone(undone(c)!)).toEqual(a)
    expect(undone(undone(undone(c)!)!)).toEqual(start(guitar))
    expect(undone(start(guitar))).toBeNull()
  })

  test('the last eight can be undone', () => {
    let state = start(guitar)
    for (let i = 0; i < 11; i++) state = make(state, i % 2 ? 'light' : 'dark')
    expect(state.past).toHaveLength(8)
  })

  test('starting again does not share the app’s list', () => {
    const state = start(guitar)
    state.order.push('x')
    expect(guitar.order).toEqual(['chords', 'strum', 'tune'])
  })
})

describe('a point on a tilted screen', () => {
  test('is moved and scaled with a flat one', () => {
    const at = project([{ x: 10, y: 20 }, { x: 205, y: 20 }, { x: 205, y: 442 }, { x: 10, y: 442 }], 0.5, 0.25)
    expect(at.x).toBeCloseTo(107.5)
    expect(at.y).toBeCloseTo(125.5)
  })

  test('follows the perspective, not a straight blend of the corners', () => {
    // A square tipped back: the far edge is shorter, so the diagonals cross above the middle of the sides.
    const quad = [{ x: 25, y: 0 }, { x: 75, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] as const
    const middle = project(quad, 0.5, 0.5)
    expect(middle.x).toBeCloseTo(50)
    expect(middle.y).toBeCloseTo(100 / 3)
    quad.forEach((corner, i) => {
      const at = project(quad, i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0)
      expect(at.x).toBeCloseTo(corner.x)
      expect(at.y).toBeCloseTo(corner.y)
    })
  })
})
