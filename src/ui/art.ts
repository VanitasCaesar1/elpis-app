import type { Art, Shape } from 'app-kit'

const line = (d: string, width: number, colour: string): Art =>
  ({ width: 24, height: 24, shapes: [{ d, stroke: colour, strokeWidth: width, lineCap: 'round', lineJoin: 'round' }] })

export const sendArt = (colour: string) => line('M12 19V5M6 11l6-6 6 6', 2.6, colour)
/** An icon with a white edge, so it can be read on any colour. */
export const sticker = (shapes: readonly Shape[]): Art => ({
  width: 32, height: 30,
  shapes: [
    ...shapes.map(s => ({ ...s, fill: s.fill ? '#FFFFFF' : s.fill, stroke: '#FFFFFF', strokeWidth: (s.stroke ? s.strokeWidth ?? 1 : 0) + 3.4, lineJoin: 'round', opacity: 1, fillOpacity: 1, strokeOpacity: 1 })),
    ...shapes,
  ],
})
/** Several small cards: the way to the other apps. */
export const appsArt = (colour: string): Art =>
  ({ width: 24, height: 24, shapes: [{ d: 'M8 5h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2 8v8M22 8v8', stroke: colour, strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round' }] })
export const backArt = (colour: string) => line('M15 5l-7 7 7 7', 2.8, colour)
export const stopArt = (colour: string): Art =>
  ({ width: 24, height: 24, shapes: [{ d: 'M9 6h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z', fill: colour }] })
