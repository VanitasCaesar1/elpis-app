// The film as the page is built with it: the addresses of the two cuts, which carry a hash of what is in them, and the picture each place starts from.
import { createHash } from 'node:crypto'
import FILM from './film.json'
import type { Cut, CutName, Film } from './film.d.ts'

const film = FILM as unknown as Film

function dress(name: CutName) {
  const cut = film.cuts[name]
  if (!cut) throw new Error(`No ${name} film. Run: bun scripts/film.ts <folder of frames>`)
  const text = JSON.stringify({ ...cut, segments: cut.segments.map(({ poster, blur, ...s }) => s) }), hash = createHash('sha256').update(text).digest('hex').slice(0, 10)
  return { cut, text, slug: `${name}-${hash}`, path: `/film/${name}-${hash}.json` }
}

export const cuts = { land: dress('land'), port: dress('port') } satisfies Record<CutName, { cut: Cut, text: string, slug: string, path: string }>

/** The first picture of a part of the film, in one of the cuts. */
export const poster = (name: CutName, segment: string) => cuts[name].cut.segments.find(s => s.name === segment)!
