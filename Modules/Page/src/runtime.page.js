// What runs in a page before the code Claude wrote: the `app` global and nothing else it can use to get out.
// `scripts/embed.ts` turns this file into runtime.generated.ts; run it after any change here.
function elpisRuntime(o) {
  document.currentScript.remove()
  // Kept here before the screen's code can replace them.
  const send = dispatchEvent.bind(window), Note = CustomEvent
  const stringify = JSON.stringify, parse = JSON.parse, now = performance.now.bind(performance)
  // The app's own script, which the page can't see, hears this and decides what goes on.
  const post = m => { send(new Note('elpis-post', { detail: stringify(m) })) }
  const subs = []
  let data = o.data, person = o.person, telling = false, touched = -1e9, moved = -1e9
  const oops = e => post({ t: 'oops', text: String(e && e.message || e).slice(0, 300) })
  const safe = fn => { try { fn(data) } catch (e) { oops(e) } }
  const tell = () => { telling = true; try { subs.forEach(safe) } finally { telling = false } }
  const app = {
    get data() { return data },
    get person() { return person },
    save() { if (telling) return; post({ t: 'save', data: parse(stringify(data)) }); tell() },
    on(fn) { subs.push(fn); telling = true; try { safe(fn) } finally { telling = false } },
    go(id) { post({ t: 'go', id: String(id) }) },
    did(label) { if (now() - touched > 1500) return; touched = -1e9; post({ t: 'did', label: String(label).slice(0, 80) }) },
  }
  window.app = app

  // Leaving a screen looks like leaving a page: it is told, and its sound is cut either way.
  let seen = true
  const sounds = []
  Object.defineProperty(document, 'hidden', { get: () => !seen })
  Object.defineProperty(document, 'visibilityState', { get: () => seen ? 'visible' : 'hidden' })
  const Real = window.AudioContext || window.webkitAudioContext
  if (Real) window.AudioContext = window.webkitAudioContext = class extends Real { constructor(...a) { super(...a); sounds.push(this) } }
  const light = on => {
    if (on === seen) return
    seen = on
    document.dispatchEvent(new Event('visibilitychange'))
    for (const c of sounds) if (c.state !== 'closed') (on ? c.resume() : c.suspend()).catch(() => {})
  }
  addEventListener('error', e => oops(e.error || e.message))
  addEventListener('unhandledrejection', e => oops(e.reason))
  const wear = c => {
    const r = document.documentElement
    for (const k of ['bg', 'fg', 'accent']) r.style.setProperty('--' + k, c[k])
    r.style.colorScheme = c.dark ? 'dark' : 'light'
  }
  wear(o.colours)
  for (const k of ['pointerdown', 'pointerup', 'keydown']) addEventListener(k, e => { if (e.isTrusted) touched = now() }, true)
  // So the face can look at the finger.
  const touch = e => { moved = now(); post({ t: 'touch', x: Math.round(e.clientX), y: Math.round(e.clientY) }) }
  addEventListener('pointerdown', e => { if (e.isTrusted) touch(e) }, { capture: true, passive: true })
  addEventListener('pointermove', e => { if (e.isTrusted && now() - moved >= 33) touch(e) }, { capture: true, passive: true })

  // No way out: the app's own rules stop loading, and these keep what they don't cover out of the page.
  new MutationObserver(l => {
    for (const r of l) for (const n of r.addedNodes) if (n.nodeType === 1)
      for (const x of [n, ...n.querySelectorAll('*')]) if (/^(iframe|frame|object|embed|link|base|meta)$/i.test(x.localName)) x.remove()
  }).observe(document, { childList: true, subtree: true })
  addEventListener('click', e => {
    const n = e.target.closest?.('a[href],area[href]')
    if (!n) return
    e.preventDefault()
    const id = (n.getAttribute('href') || '').replace(/^#/, ''), to = id && document.getElementById(id)
    if (to) to.scrollIntoView()
    else if (/^[a-z][a-z0-9-]*$/.test(id)) app.go(id)
  }, true)

  Object.defineProperty(window, 'elpisReceive', {
    value: json => {
      const m = parse(json)
      if (m.t === 'data') { data = m.data; tell() }
      else if (m.t === 'wear') wear(m.colours)
      else if (m.t === 'seen') light(m.on)
      else if (m.t === 'draw') {
        const d = document.getElementById('draft')
        if (!d) return
        d.innerHTML = m.html
        if ([...d.querySelectorAll('h1,h2,p,span,b,button,path,rect,circle')].filter(n => shown(n) && n.getBoundingClientRect().width > 50).length > 3) post({ t: 'drawn' })
      }
      else if (m.t === 'check') post({ t: 'checked', found: check() })
    },
  })

  // What a careful person would notice at a glance, measured.
  function shown(n) {
    const s = getComputedStyle(n), r = n.getBoundingClientRect()
    return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .05 && r.width > 0 && r.height > 0 ? r : null
  }
  function check() {
    // The tab bar covers the bottom 96 pixels and the clock the top 52. The face's head stands above the bar's right end.
    const height = o.height || innerHeight
    const behindFace = r => r.height < 360 && r.right > innerWidth - 66 && r.bottom > height - 120 && r.top < height
    const move = 'is behind the face in the bottom right corner. End it above y=712 or left of x=312.'
    const out = [], name = n => `<${n.tagName.toLowerCase()}${n.className && n.className.baseVal == null ? ' class="' + n.className + '"' : ''}> "${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 30)}"`
    const el = document.scrollingElement
    const scrolls = n => {
      for (; n && n !== document.documentElement; n = n.parentElement) {
        const s = getComputedStyle(n)
        if (/auto|scroll/.test(s.overflowY + s.overflowX) && (n.scrollHeight > n.clientHeight + 2 || n.scrollWidth > n.clientWidth + 2)) return true
      }
      // A stray margin makes a page a little too tall. Only one that can scroll clear of the tab bar is excused.
      return el.scrollHeight > innerHeight + 96 && !/hidden|clip/.test(getComputedStyle(document.body).overflowY)
    }
    if (el.scrollWidth > innerWidth + 1) out.push(`The page is ${el.scrollWidth}px wide, so it scrolls sideways.`)
    for (const n of document.querySelectorAll('button,a,input,select,textarea,[role=button],[role=slider]')) {
      const r = shown(n)
      if (!r) continue
      if ((r.width < 43.5 || r.height < 43.5) && !/range|checkbox|radio/.test(n.type || '')) out.push(`${name(n)} is only ${Math.round(r.width)} by ${Math.round(r.height)}px.`)
      if (!scrolls(n) && r.top + r.height / 2 > height - 96) out.push(`${name(n)} is under the tab bar at y=${Math.round(r.top)}.`)
      else if (!scrolls(n) && behindFace(r)) out.push(`${name(n)} ${move}`)
      if (!scrolls(n) && r.height < 700 && r.bottom < 52) out.push(`${name(n)} is under the clock.`)
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let t
    while ((t = walk.nextNode())) {
      if (!t.textContent.trim() || /^(SCRIPT|STYLE|TITLE|DESC)$/i.test(t.parentElement.tagName) || !shown(t.parentElement)) continue
      const g = document.createRange()
      g.selectNodeContents(t)
      const r = g.getBoundingClientRect()
      if (!r.width || t.parentElement.closest('[aria-hidden=true]')) continue
      if ((r.left < -2 || r.right > innerWidth + 2) && !scrolls(t.parentElement)) out.push(`"${t.textContent.trim().slice(0, 30)}" runs off the ${r.left < 0 ? 'left' : 'right'} edge.`)
      else if (!scrolls(t.parentElement) && r.top > height - 94 && r.top < innerHeight) out.push(`"${t.textContent.trim().slice(0, 30)}" is hidden by the tab bar.`)
      else if (!scrolls(t.parentElement) && !t.parentElement.closest('button,[role=button]') && behindFace(r)) out.push(`"${t.textContent.trim().slice(0, 30)}" ${move}`)
    }
    // Words that sit half on a drawing and half off it are hard to read.
    const all = document.createElement('style')
    all.textContent = '*{pointer-events:auto!important}'
    document.head.append(all)
    const big = (x, y, own) => {
      for (const n of document.elementsFromPoint(x, y)) {
        if (n === own || n.contains(own) || own.contains(n) || n.closest('text') || !(n instanceof SVGGeometryElement)) continue
        const r = n.getBoundingClientRect(), s = getComputedStyle(n)
        if (r.width < 40 || r.height < 40 || s.fill === 'none' || +s.opacity < .3 || +s.fillOpacity < .3 || n.closest('[opacity]')?.getAttribute('opacity') < .3) continue
        return n
      }
      return null
    }
    const lines = [], words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), said = new Set()
    while ((t = words.nextNode())) {
      const own = t.parentElement
      if (!t.textContent.trim() || said.has(own) || /^(SCRIPT|STYLE|TITLE|DESC)$/i.test(own.tagName) || !shown(own)) continue
      said.add(own)
      const g = document.createRange()
      g.selectNodeContents(t)
      const hit = []
      let r
      for (r of g.getClientRects()) {
        if (r.width < 8 || r.top > height - 104 || r.bottom < 50) continue
        lines.push([own, r, t.textContent.trim().slice(0, 24)])
        for (const fx of [.04, .35, .65, .96]) for (const fy of [.25, .75]) hit.push(!!big(r.left + r.width * fx, r.top + r.height * fy, own))
      }
      if (hit.includes(true) && hit.includes(false)) out.push(`"${t.textContent.trim().slice(0, 30)}" near y=${Math.round(r.top)} runs across the edge of a drawing. Give it clear space, or put it fully inside.`)
    }
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const [a, p, x] = lines[i], [b, q, y] = lines[j]
      if (a === b || a.contains(b) || b.contains(a)) continue
      const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
      if (w > 6 && h > Math.min(p.height, q.height) * .22) out.push(`"${x}" and "${y}" overlap near y=${Math.round(p.top)}.`)
    }
    all.remove()
    const bad = [...document.querySelectorAll('svg *')].find(n => [...n.attributes].some(a => /NaN|undefined/.test(a.value)))
    if (bad) out.push(`<${bad.tagName}> has NaN or undefined in an attribute.`)
    return [...new Set(out)].slice(0, 8)
  }
}
