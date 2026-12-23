// Writes every recorded screen as a page the site can run in a sandboxed frame, wrapped exactly as the app wraps it,
// and the rest of what the phone needs to `src/phone/apps.json`, so the screens' code never enters the site's script.
import { mkdir, rm } from 'node:fs/promises'
import { documentFor } from '../../Modules/Page/src/document.ts'
import { parseIcon, type IconShape } from '../../src/brain/icon.ts'
import { INK } from '../src/phone/ink.ts'
import type { AppId, AppSpec, Colours, TabSpec } from '../src/phone/types.ts'

interface RecordedTab { id: string; name: string; icon: string; light: Colours; dark: Colours; code: string }
interface Recording {
  name: string
  data: Record<string, unknown>
  tabs: RecordedTab[]
  more?: { tab: RecordedTab; order: string[] }
}

interface Left {
  data?: Record<string, unknown>
  /** What one tab alone finds instead. */
  only?: Record<string, Record<string, unknown>>
  /** Run in a tab once it is there. */
  then?: Record<string, string>
}
/** How the film leaves an app on its phone, so that the live one takes over from the same picture. */
const LEFT: Record<AppId, Left> = {
  // The numbered discs lie on the strings.
  guitar: { then: { chords: `const d=document.getElementById('dots');d.parentNode.append(d)` } },
  // The first run is done, and the tab it was run in still has to say so: one that began long ago is over as soon as the screen opens.
  run: {
    data: { nextRun: 2, done: [{ run: 1, date: '' }] },
    only: { run: { nextRun: 1, done: [], active: { run: 1, startedAt: 0, pausedAt: null, pausedMs: 0, skippedMs: 0 } } },
  },
  spanish: { data: { sayIndex: 2 }, then: { say: `document.getElementById('plate').click()` } },
  plants: {
    data: { pots: [{ id: 'basil', name: 'Basil', kind: 'Basil', days: 1, lastWatered: null }] },
    // Her head was over the last of these buttons.
    then: { rescue: `for(const b of document.querySelectorAll('.nav'))Object.assign(b.style,{top:'654px',height:'56px'})` },
  },
}

// WebKit writes a repeating gradient out stop by stop and converts every one of them, so each time the wound strings were painted
// the whole page stood still for a second. One turn of the winding, tiled, is the same picture.
const WINDING = 'linear-gradient(172deg,#f3cf8d 0 1px,#b9813f 1px 2px,#6d451f 2px 3px)'
// The film has played the song's first line: it stops at “star”.
const SONG = 'let i=0,done=false,bpm=60'
// The phone on the page is light until it is asked for dark, whatever the visitor's own system is. The screen's runtime writes on the root which one it is.
const DARK = /@media ?\(prefers-color-scheme:dark\)\{([^{}]+\{[^{}]*\})\}/g

// "only", so that a browser that darkens pages by itself leaves the screens as they are.
const WEARS = 'colorScheme=c.dark?"dark":"light"', KEEPS = 'colorScheme=c.dark?"dark":"only light"'

const IDS: [AppId, string][] = [['guitar', 'First Frets'], ['run', 'Bib 5K'], ['spanish', 'En Casa'], ['plants', 'Balcony']]

// The page is a separate document with an opaque origin: this is all that joins it to the phone around it.
// The last thing in it says that the page is there.
const HERE = `<script>document.currentScript.remove();parent.postMessage('{"t":"drawn"}','*')</script>`
const BRIDGE = `<script>(function(){document.currentScript.remove();const up=parent;addEventListener('elpis-post',e=>up.postMessage(e.detail,'*'));addEventListener('message',e=>{if(e.source===up)window.elpisReceive(e.data)})})()</script>`

function page(tab: RecordedTab, data: Record<string, unknown>, then?: string) {
  const html = documentFor({ code: tab.code, colours: { ...tab.light, dark: false }, data, person: '' }).replace(DARK, ':root[style*="color-scheme: dark"] $1')
  if (html.includes('prefers-color-scheme')) throw new Error(`${tab.name} asks the visitor's system whether it is dark, in a way this doesn't know`)
  if (!html.includes(WEARS)) throw new Error('The runtime sets the colour scheme in a way this doesn’t know')
  return html
    .replace(WEARS, KEEPS)
    .replace('url("/archivo.woff2")', 'url("/fonts/archivo.woff2")')
    .replace('url("/plex.woff2")', 'url("/fonts/plex.woff2")')
    .replace(`repeating-${WINDING}`, `${WINDING} 0 0/100% 3px`)
    .replace(SONG, SONG.replace('0', '6'))
    .replace('</head>', () => `${BRIDGE}</head>`)
    .replace('</body>', () => `${then ? `<script>addEventListener('load',()=>{${then}})</script>` : ''}${HERE}</body>`)
}

/** Drawn again from the shapes the app itself would draw, so nothing else Claude wrote comes with them. */
function drawn(s: IconShape) {
  const dash = s.dash.length ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''
  const stroke = s.stroke
    ? ` stroke="${s.stroke}" stroke-width="${s.strokeWidth}" stroke-linecap="${s.lineCap}" stroke-linejoin="${s.lineJoin}"${dash}`
    : ''
  return `<path d="${s.d.replace(/[^\w\s.,+-]/g, '')}" fill="${s.fill ?? 'none'}"${stroke} fill-rule="${s.fillRule}" opacity="${s.opacity}" transform="matrix(${s.transform.join(' ')})"/>`
}

const spec = (t: RecordedTab): TabSpec => ({
  id: t.id, name: t.name, icon: parseIcon(t.icon, INK).map(drawn).join(''), light: t.light, dark: t.dark,
})

const recordings = (await Bun.file(new URL('../../tests/recordings.json', import.meta.url)).json()) as Recording[]
const live = new URL('../public/live/', import.meta.url)
await rm(live, { recursive: true, force: true })

const apps = {} as Record<AppId, AppSpec>
for (const [id, name] of IDS) {
  const r = recordings.find(x => x.name === name)
  if (!r) throw new Error(`No recording of ${name}`)
  const tabs = r.more ? [...r.tabs, r.more.tab] : r.tabs
  await mkdir(new URL(`${id}/`, live), { recursive: true })
  const left = LEFT[id], data = { ...r.data, ...left.data }
  for (const t of tabs) await Bun.write(new URL(`${id}/${t.id}.html`, live), page(t, { ...data, ...left.only?.[t.id] }, left.then?.[t.id]))
  let extra: AppSpec['extra'] = null
  if (r.more) {
    const { tab, order } = r.more
    extra = { id: tab.id, after: order[order.indexOf(tab.id) - 1] ?? '' }
  }
  apps[id] = { name, data, order: r.tabs.map(t => t.id), extra, tabs: tabs.map(spec) }
}
await Bun.write(new URL('../src/phone/apps.json', import.meta.url), `${JSON.stringify(apps, null, 1)}\n`)
console.log(`Wrote ${Object.values(apps).reduce((n, a) => n + a.tabs.length, 0)} screens`)
