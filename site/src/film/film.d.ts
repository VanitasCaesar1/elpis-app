/** The shape of film.json, written by scripts/film.ts. */

export type CutName = 'land' | 'port'
export type Codec = 'av01' | 'avc1'

/** One segment in one codec: its chunks back to back in one file, one chunk a frame. */
export interface Stream {
  file: string
  codec: string
  sizes: number[]
  /** base64 decoder description (avcC). AV1 carries its own. */
  description?: string
}

/** One entry a frame as fractions of the picture, or null where it is out of the picture. One entry alone holds for every frame. */
export type Marks = (number[] | null)[] | null

export interface Segment {
  name: string
  loop: boolean
  fps: number
  frames: number
  /** The corners of the phone's glass, eight numbers clockwise from top left. */
  corners: Marks
  /** The corners of the thing in the picture that the page writes on. */
  sign: Marks
  /** Where the page draws Persona: her head's middle, its height, and two points on the edge she stands behind. */
  sun: Marks
  poster: { avif: string, jpg: string }
  /** A 24 px wide data URI to blur up from. */
  blur: string
  av01: Stream
  avc1: Stream
}

export interface Cut {
  width: number
  height: number
  /** A key frame every this many frames. */
  key: number
  segments: Segment[]
}

export interface Film {
  cuts: Partial<Record<CutName, Cut>>
}
