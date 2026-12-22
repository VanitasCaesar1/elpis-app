import { RUNTIME } from './runtime.generated'

export interface Colours {
  bg: string
  fg: string
  accent: string
  dark: boolean
}

export interface PageDocument {
  /** The screen Claude wrote, or null for the blank page that shows a draft while it is written. */
  code: string | null
  colours: Colours
  data: Record<string, unknown>
  person: string
  /** The height `check` measures against, in CSS pixels, if it isn't the page's own. */
  height?: number
}

const FACES =
  '@font-face{font-family:Archivo;src:url("/archivo.woff2") format("woff2");font-weight:100 900;font-stretch:62% 125%;font-display:block}@font-face{font-family:Plex;src:url("/plex.woff2") format("woff2");font-weight:500;font-display:block}'
const BASE =
  '*{box-sizing:border-box}html,body{margin:0;height:100%}body{background:var(--bg);color:var(--fg);font-family:Archivo,sans-serif;font-size:17px;line-height:1.3;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;overflow-x:hidden;scrollbar-width:none;transition:background-color .3s,color .3s}::-webkit-scrollbar{display:none}button,input,select,textarea{font:inherit;color:inherit}button{border:0;background:none;padding:0;cursor:pointer;touch-action:manipulation}input,textarea{-webkit-user-select:text;user-select:text}:focus-visible{outline:3px solid var(--fg);outline-offset:3px}'

/** JSON that can sit inside a script element without ending it or breaking a line. */
const inline = (value: unknown) =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

/** The whole document for one screen. The app's web view adds the rules that keep it offline. */
export function documentFor({ code, colours, data, person, height }: PageDocument): string {
  const body =
    code === null
      ? '<div id="draft" style="height:100%"></div>'
      : code.replace(/<\/?(iframe|object|embed|link|base|meta)\b[^>]*>/gi, '')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=390, user-scalable=no"><style>${FACES}${BASE}</style><script>(${RUNTIME})(${inline({ colours, data, person, height })})</script></head><body>${body}</body></html>`
}
