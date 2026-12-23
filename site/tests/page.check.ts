/**
 * The built home page, used the way a visitor would, in Playwright WebKit. Not part of `bun test`:
 * it needs `bun run build` first and takes about a minute.
 *
 *   bun tests/page.check.ts [part of a check's name]
 */
import { join } from 'node:path'
import { webkit, type BrowserContextOptions, type Page } from 'playwright'
import film from '../src/film/film.json'
import { fit, quad } from '../src/stage/fit.ts'

const site = join(import.meta.dirname, '..'), port = 4300 + Math.floor(Math.random() * 90), url = `http://localhost:${port}/`
const only = process.argv[2] ?? ''

const LAPTOP: BrowserContextOptions = { viewport: { width: 1280, height: 800 } }
const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }

const checks: [name: string, options: BrowserContextOptions, run: (page: Page) => Promise<void>][] = []
const check = (name: string, options: BrowserContextOptions, run: (page: Page) => Promise<void>) => { if (name.includes(only)) checks.push([name, options, run]) }

function same(got: unknown, wanted: unknown, what: string) {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`)
}
const wait = (page: Page, what: string, test: () => unknown, ms = 15_000) => page.waitForFunction(test, null, { timeout: ms }).catch(() => { throw new Error(`never: ${what}`) })
/** Which place is on the screen with everything said, and which app is live on its phone. */
const at = (page: Page) => page.evaluate(() => ({ place: document.querySelector('.words.is-said')?.closest('.beat')?.id ?? '', app: document.querySelector('.glass.is-on .ph')?.getAttribute('aria-label') ?? '' }))
const arrive = async (page: Page, place: string, app: string) => {
  await page.waitForFunction(([p, a]) => document.querySelector('.words.is-said')?.closest('.beat')?.id === p && (!a || document.querySelector('.glass.is-on .ph')?.getAttribute('aria-label') === a), [place, app], { timeout: 20_000 })
    .catch(async () => { throw new Error(`never got to ${place} with ${app}, but to ${JSON.stringify(await at(page))}`) })
}
const open = async (page: Page, path = '') => {
  await page.goto(url + path, { waitUntil: 'load' })
  await wait(page, 'the film ready', () => /is-moving|is-still/.test(document.documentElement.className))
}
/** Scrolls to a place's stop at once: where its address leads. */
const visit = (page: Page, id: string) => page.evaluate(id => {
  const el = document.getElementById(id)!
  scrollTo({ top: el.offsetTop - (parseFloat(el.style.scrollMarginTop) || 0) + 2, behavior: 'instant' })
}, id)
/** Scrolls to a frame of the flight that leads to a place. */
const midway = (page: Page, id: string, frame: number) => page.evaluate(([id, frame, segments]) => {
  const el = document.getElementById(id)!, { frames } = segments.find(s => s.name === el.dataset['flight'])!
  const at = el.offsetTop - parseFloat(el.style.scrollMarginTop) - 2, from = el.offsetTop
  scrollTo({ top: from + ((at - from) * frame) / (frames - 1), behavior: 'instant' })
}, [id, frame, film.cuts.land.segments.map(({ name, frames }) => ({ name, frames }))] as const)
/** Whether the live phone has the song's tab. */
const hasSong = (page: Page, isThere: boolean) => page.waitForFunction(is => [...document.querySelectorAll('.glass.is-on [role=tab]')].some(t => t.textContent!.includes('Twinkle')) === is, isThere, { timeout: 5000 }).catch(() => { throw new Error(`the song never ${isThere ? 'came' : 'went'}`) })

check('asking for guitar goes there, and the phone is live', LAPTOP, async page => {
  await open(page)
  await page.locator('#need').fill('I want to learn guitar')
  await page.keyboard.press('Enter')
  await arrive(page, 'guitar', '')
  await wait(page, 'a live screen', () => !!document.querySelector('.glass.is-on iframe'))
})
for (const [n, [words, place]] of ([['Run a 5K', 'run'], ['Speak Spanish', 'spanish'], ['Keep basil alive', 'basil']] as const).entries()) {
  check(`the ready one “${words}” goes to its place`, n ? LAPTOP : PHONE, async page => {
    await open(page)
    await page.getByRole('button', { name: words }).click()
    await arrive(page, place, '')
    await wait(page, 'a live screen', () => !!document.querySelector('.glass.is-on iframe'))
  })
}
check('something it can’t do here gets an answer, and typing again clears it', LAPTOP, async page => {
  await open(page)
  await page.locator('#need').fill('plan my wedding')
  await page.keyboard.press('Enter')
  await wait(page, 'an answer', () => document.querySelector('.answer')!.textContent!.includes('needs the app itself'))
  same(await page.evaluate(() => scrollY), 0, 'the page stays')
  await page.locator('#need').press('Backspace')
  same(await page.locator('.answer').textContent(), '', 'the answer after typing')
})
check('straight from one stop to another with the same app, the phone is set out for the new one', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  const frame = page.frames().find(f => f.url().includes('/live/guitar/chords'))!
  await frame.waitForFunction(() => document.getElementById('name')?.textContent === 'G', null, { timeout: 4000 }).catch(() => { throw new Error('it still shows the other chord') })
})
check('Add Twinkle Twinkle rides to the song', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', '')
  await page.getByRole('button', { name: 'Add Twinkle Twinkle' }).click()
  await arrive(page, 'twinkle', '')
  await wait(page, 'the song’s tab', () => document.querySelector('.glass.is-on .tb [aria-selected=true]')?.textContent?.includes('Twinkle'))
})
check('asked for on the live phone, the song comes too', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', '')
  await page.evaluate(() => document.querySelector<HTMLElement>('.glass.is-on .ph-face')!.click())
  const idea = page.locator('.glass.is-on .ph-ideas button', { hasText: /twinkle/i })
  await idea.waitFor({ timeout: 5000 })
  await idea.evaluate((b: HTMLElement) => b.click())
  await arrive(page, 'twinkle', '')
})
check('the song is taken back where that is said, and added again, and the visitor stays', LAPTOP, async page => {
  await open(page)
  await visit(page, 'twinkle')
  await arrive(page, 'twinkle', 'First Frets')
  await hasSong(page, true)
  for (const [words, isThere] of [['Undo it.', false], ['Add it again.', true], ['Undo it.', false]] as const) {
    await page.getByRole('button', { name: words }).click()
    await hasSong(page, isThere)
  }
  await page.waitForTimeout(1500)
  same(await at(page), { place: 'twinkle', app: 'First Frets' }, 'still there')
})
check('“Undo it” takes the song out, whatever was changed after it, and the keyboard stays there', LAPTOP, async page => {
  await open(page)
  await visit(page, 'twinkle')
  await arrive(page, 'twinkle', 'First Frets')
  await page.evaluate(() => document.querySelector<HTMLElement>('.glass.is-on .ph-face')!.click())
  await page.locator('.glass.is-on .ph-ideas button', { hasText: /dark/i }).evaluate((b: HTMLElement) => b.click())
  await page.waitForTimeout(2200)
  await hasSong(page, true)
  const button = page.locator('[data-tell]')
  await button.focus()
  await page.keyboard.press('Enter')
  await hasSong(page, false)
  await page.keyboard.press('Enter')
  await hasSong(page, true)
  await page.waitForTimeout(700)
  same(await button.evaluate(b => b === document.activeElement), true, 'the keyboard is where it was')
})
for (const colorScheme of ['light', 'dark'] as const) {
  check(`on a ${colorScheme} computer the phone is light until it is asked for dark`, { ...LAPTOP, colorScheme }, async page => {
    await open(page)
    await visit(page, 'run')
    await arrive(page, 'run', 'Bib 5K')
    // This screen has a rule of its own for the dark.
    const isDark = () => page.frames().find(f => f.url().includes('/live/run/run'))!.evaluate(() => getComputedStyle(document.getElementById('b')!).getPropertyValue('--ink') === getComputedStyle(document.documentElement).getPropertyValue('--bg'))
    same(await isDark(), false, 'its dark rule holds')
    await page.evaluate(() => document.querySelector<HTMLElement>('.glass.is-on .ph-face')!.click())
    await page.locator('.glass.is-on .ph-ideas button', { hasText: /dark/i }).evaluate((b: HTMLElement) => b.click())
    await page.waitForTimeout(2200)
    same(await isDark(), true, 'asked for dark, its dark rule holds')
  })
}
check('a form in a live screen is heard', LAPTOP, async page => {
  await open(page)
  await visit(page, 'spanish')
  await arrive(page, 'spanish', 'En Casa')
  await page.locator('.glass.is-on [role=tab]', { hasText: 'Family' }).evaluate((b: HTMLElement) => b.click())
  // WebKit lets the screen hear of it either way. Chrome and Firefox only do with this.
  same(await page.locator('.glass.is-on iframe').first().getAttribute('sandbox'), 'allow-scripts allow-forms', 'the frame’s sandbox')
  await page.waitForFunction(() => document.querySelector('.glass.is-on iframe[title$="Family"]')?.closest('.ph-ready'), null, { timeout: 5000 })
  const family = page.frames().find(f => f.url().includes('/live/spanish/family'))!
  await family.evaluate(() => {
    document.querySelector<HTMLElement>('[data-a=add]')!.click()
    const form = document.querySelector('form')!, { n, r } = form.elements as unknown as { n: HTMLInputElement, r: HTMLSelectElement }
    n.value = 'Rosa'
    r.selectedIndex = 1
    form.requestSubmit()
  })
  await family.waitForFunction(() => /Rosa/.test(document.body.textContent!) && !document.querySelector('form'), null, { timeout: 3000 }).catch(() => { throw new Error('Rosa never joined the family') })
})
for (const [words, from, ms] of [['Learn guitar', 'top', 1000], ['Add Twinkle Twinkle', 'change', 400]] as const) {
  check(`“${words}” sets off within ${ms / 1000} s`, LAPTOP, async page => {
    await open(page)
    await visit(page, from)
    await arrive(page, from, '')
    await page.waitForTimeout(1200)
    const took = await page.evaluate(words => new Promise<number>(done => {
      const y = scrollY, began = performance.now()
      const look = () => (Math.abs(scrollY - y) > 2 || performance.now() - began > 5000 ? done(performance.now() - began) : requestAnimationFrame(look));
      [...document.querySelectorAll('button')].find(b => b.textContent!.includes(words))!.click()
      look()
    }), words)
    same(took < ms, true, `it took ${took.toFixed(0)} ms`)
  })
}
check('a quarter of a window down, the film is on its way', LAPTOP, async page => {
  await open(page)
  await page.evaluate(() => scrollBy({ top: innerHeight / 4, behavior: 'instant' }))
  await wait(page, 'the first words gone', () => !document.querySelector('.hero')!.classList.contains('is-here'), 1500)
})
check('on a phone, what is written in a scene has gone before the next one gets in front of it', PHONE, async page => {
  await open(page)
  const light = (id: string) => page.evaluate(id => { const el = document.querySelector<HTMLElement>(`#${id} .words`)!; return el.classList.contains('is-here') ? Number(getComputedStyle(el).opacity) : 0 }, id)
  for (const [id, next] of [['run', 'spanish'], ['spanish', 'basil']] as const) {
    const [goes, gone] = (await page.locator(`#${id} .words`).getAttribute('data-goes-tall'))!.split('-').map(Number) as [number, number], { port } = film.cuts
    const flight = port.segments.find(s => s.name === { spanish: 'plates', basil: 'basil' }[next])!
    for (const [frame, from, to] of [[goes, 0.95, 1], [Math.round((goes + gone) / 2), 0.2, 0.8], [gone - 1, 0, 0.1], [gone, 0, 0]] as const) {
      await midway(page, next, frame)
      await page.waitForTimeout(700)
      const is = await light(id)
      same(is >= from && is <= to, true, `${frame} frames on, the words at ${id} are at ${is.toFixed(2)}`)
      if (!is) continue
      const end = await page.evaluate(id => Math.max(...[...document.querySelectorAll(`#${id} .words > :is(h2, p)`)].map(el => el.getBoundingClientRect().bottom)), id)
      const glass = Math.min(...quad((flight.corners as number[][])[frame]!, fit(port, 390, 844)).map(p => p.y))
      same(glass - end > 3, true, `${frame} frames on, the writing at ${id} ends at ${end.toFixed(0)} and the phone in front of it begins at ${glass.toFixed(0)}`)
    }
  }
})
check('the run that is done is done in the plan too', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.glass.is-on [role=tab]')].find(t => t.textContent!.includes('Plan'))!.click())
  await wait(page, 'the plan', () => document.querySelector('.glass.is-on [role=tab][aria-selected=true]')?.textContent?.includes('Plan'))
  const plan = () => page.frames().find(f => f.url().includes('/live/run/plan'))
  for (let i = 0; i < 40 && !plan(); i++) await page.waitForTimeout(100)
  const frame = plan()!
  await frame.waitForFunction(() => /Torn off\s+2\s+30 min\s.*up next/.test(document.body.innerText), null, { timeout: 5000 }).catch(async () => { throw new Error(`the plan says: ${(await frame.evaluate(() => document.body.innerText)).slice(0, 200)}`) })
})
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`nothing out of sight takes a press, on ${size}`, options, async page => {
    await open(page)
    for (const id of ['top', 'guitar', 'basil', 'twinkle']) {
      await visit(page, id)
      await arrive(page, id, '')
      await page.waitForTimeout(600)
      const hidden = await page.evaluate(() => {
        const found = new Set<string>()
        for (let y = 6; y < innerHeight; y += 12) for (let x = 6; x < innerWidth; x += 12) {
          const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('a, button, input, form')
          if (el && (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('.words:not(.is-here)'))) found.add(el.textContent!.trim() || el.id)
        }
        return [...found]
      })
      same(hidden, [], `pressed at ${id}`)
    }
  })
}
check('open Tune four times and it is offered first, then undone', LAPTOP, async page => {
  await open(page)
  await page.locator('.giant').scrollIntoViewIfNeeded()
  const tab = (name: string) => page.locator('.giant .tb').getByRole('tab', { name })
  const order = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.giant .tb-tab')].map(b => ({ n: b.textContent!.trim(), x: b.getBoundingClientRect().left })).sort((a, b) => a.x - b.x).map(b => b.n))
  const was = await order()
  for (let i = 0; i < 4; i++) { await tab('Tune').click(); await tab('Chords').click() }
  await wait(page, 'an offer', () => document.querySelector('.nudge.is-on p')?.textContent?.includes('Put it first?'))
  await page.getByRole('button', { name: 'Put it first' }).click()
  await page.waitForTimeout(700)
  same((await order())[0], 'Tune', 'the first tab')
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await page.waitForTimeout(700)
  same(await order(), was, 'the tabs after Undo')
})
check('the header leaves going down and comes back going up', LAPTOP, async page => {
  await open(page)
  const header = (isThere: boolean) => page.waitForFunction(t => document.querySelector('header')!.getBoundingClientRect().bottom > 20 === t, isThere, { timeout: 5000 }).catch(() => { throw new Error(`the header never ${isThere ? 'came' : 'left'}`) })
  await header(true)
  await page.evaluate(() => scrollTo({ top: 1400, behavior: 'instant' }))
  await header(false)
  await page.evaluate(() => scrollBy({ top: -200, behavior: 'instant' }))
  await header(true)
})
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`the waitlist: the form answers on ${size}`, options, async page => {
    await open(page)
    await page.getByRole('link', { name: 'Join the waitlist' }).click()
    await arrive(page, 'early', '')
    await wait(page, 'the field focused', () => document.activeElement?.id === 'email')
    const said = (words: string) => page.waitForFunction(w => document.querySelector('[data-said]')!.textContent === w, words, { timeout: 8000 }).catch(async () => { throw new Error(`it says “${await page.locator('[data-said]').textContent()}”, not “${words}”`) })
    await page.locator('#email').fill('nobody')
    await page.keyboard.press('Enter')
    await said('That email address doesn’t look right.')
    same(await page.locator('#email').getAttribute('aria-invalid'), 'true', 'the field is marked')
    await page.locator('#email').fill('someone@example.com')
    await page.keyboard.press('Enter')
    await said('You’re on the list.')
    await page.locator('.last [type=submit]').click()
    await said('You’re already on the list.')
    const box = await page.evaluate(() => { const a = document.querySelector('[data-said]')!.getBoundingClientRect(), f = document.querySelector('footer')!.getBoundingClientRect(); return { bottom: a.bottom, window: innerHeight, isOver: a.bottom > f.top && f.top < innerHeight && a.right > f.left && a.width > 0 && f.top < a.bottom } })
    same(box.bottom < box.window, true, `the answer is on the screen (${JSON.stringify(box)})`)
  })
}
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE], ['a laptop, with less motion', { ...LAPTOP, reducedMotion: 'reduce' }]] as const) {
  check(`she is glad when someone joins on ${size}`, options, async page => {
    await open(page)
    await visit(page, 'early')
    await arrive(page, 'early', '')
    await page.locator('#email').fill('someone@example.com')
    await page.waitForTimeout(700)
    const [before, after] = await page.evaluate(async () => {
      const $ = <T extends Element = HTMLElement>(css: string) => document.querySelector<T>(css)!
      const sun = $('.sun'), canvas = $<HTMLCanvasElement>('.sun canvas'), form = $<HTMLFormElement>('.last form'), button = $('.last [type=submit]')
      const next = () => new Promise(requestAnimationFrame), top = () => sun.getBoundingClientRect().top
      /** How much of her is white: her eyes. */
      const eyes = () => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
        let n = 0
        for (let i = 0; i < data.length; i += 4) if (Math.min(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!) > 250) n++
        return n
      }
      const isInside = (el: Element) => {
        const a = el.getBoundingClientRect(), b = button.getBoundingClientRect()
        return a.height > 0 && Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 3
      }
      const look = async () => {
        let open = 0
        // The widest of some, since she may blink.
        for (let i = 0; i < 30; i++) { open = Math.max(open, eyes()); await next() }
        return { eyes: open, words: [...button.querySelectorAll('span')].some(isInside), tick: isInside(button.querySelector('svg')!), warm: new DOMMatrix(getComputedStyle($('.last .bar-warm'), '::before').transform).a }
      }
      const before = await look(), start = top()
      let highest = start
      form.requestSubmit()
      for (const end = performance.now() + 1700; performance.now() < end; await next()) highest = Math.min(highest, top())
      return [before, { ...await look(), jump: (start - highest) / (sun.clientHeight * 0.368) }] as const
    })
    const seen = JSON.stringify({ before, after })
    same([before.words, before.tick, after.words, after.tick], [true, false, false, true], `the words in the button and the tick, before and after: ${seen}`)
    same([before.warm < 0.9, after.warm >= 1], [true, true], `her light along the bar, all of it once it is sent: ${seen}`)
    same(after.eyes < before.eyes * 0.8, true, `her eyes smile: ${seen}`)
    same('reducedMotion' in options ? after.jump === 0 : after.jump > 0.2 && after.jump < 0.4, true, `how high she jumps, in heads: ${seen}`)
    // On a phone its keyboard would be in front of her.
    same(await page.evaluate(() => document.activeElement?.id === 'email'), size !== 'a phone', 'the field still focused')
    await page.locator('#email').fill('another@example.com')
    await wait(page, 'the words back in the button', () => !document.querySelector('.last [data-state]') && [...document.querySelectorAll('.last [type=submit] span')].some(s => { const a = s.getBoundingClientRect(), b = s.parentElement!.getBoundingClientRect(); return a.height > 0 && Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 3 }), 2000)
  })
}
check('an address of some length can be read in the box on a phone', PHONE, async page => {
  await open(page)
  await visit(page, 'early')
  await arrive(page, 'early', '')
  await page.locator('#email').fill('firstname.last@example.com')
  const [long, wide] = await page.evaluate(() => { const el = document.querySelector<HTMLInputElement>('#email')!; return [el.scrollWidth, el.clientWidth] })
  same(long! <= wide!, true, `the address is ${long} px long and the box ${wide}`)
})
check('offline, the address stays in the box', LAPTOP, async page => {
  await open(page)
  await page.getByRole('link', { name: 'Join the waitlist' }).click()
  await arrive(page, 'early', '')
  await page.route('**/api/waitlist', r => r.abort())
  await page.locator('#email').fill('someone@example.com')
  await page.keyboard.press('Enter')
  await wait(page, 'a reason', () => /didn’t go through|offline/.test(document.querySelector('[data-said]')!.textContent!))
  same(await page.locator('#email').inputValue(), 'someone@example.com', 'the address')
})
check('the keyboard alone gets everywhere', LAPTOP, async page => {
  await open(page)
  const seen: string[] = []
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press('Alt+Tab') // WebKit's own key for every link and button
    // The film may first have to go to where it is.
    const now = await page.evaluate(async () => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return ''
      const isSeen = () => { const box = el.getBoundingClientRect(); return box.width > 0 && box.bottom > 0 && box.top < innerHeight && !el.closest('.words:not(.is-here)') && el.checkVisibility({ opacityProperty: true }) }
      for (let i = 0; i < 40 && !isSeen(); i++) await new Promise(done => setTimeout(done, 50))
      const near = el.closest('.beat, .over, header'), name = el.getAttribute('aria-label') ?? el.textContent!.trim().slice(0, 30)
      return `${near?.id || near?.tagName || ''}|${name || el.id}|${isSeen() ? 'seen' : 'NOT SEEN'}`
    })
    if (now && !seen.includes(now)) seen.push(now)
    if (now.includes('Privacy')) break
  }
  const lost = seen.filter(s => s.endsWith('NOT SEEN'))
  if (process.env.SAY) console.log(seen.join('\n'))
  same(lost, [], 'focused but out of sight')
  for (const x of ['Elpis', 'Go', 'Learn guitar', 'Add Twinkle Twinkle', 'Join the waitlist', 'Privacy']) if (!seen.some(s => s.includes(x))) throw new Error(`never reached ${x}: ${seen.join(', ')}`)
})
check('the field that comes after the questions is shown when the keyboard gets to it', LAPTOP, async page => {
  await open(page)
  await page.evaluate(() => [...document.querySelectorAll('dd')].at(-1)!.scrollIntoView({ behavior: 'instant', block: 'center' }))
  await page.waitForTimeout(300)
  await page.evaluate(() => document.querySelector<HTMLElement>('#email')!.focus({ preventScroll: true }))
  await arrive(page, 'early', '')
})
check('an address with a stop in it opens there', LAPTOP, async page => {
  await open(page, '#basil')
  await arrive(page, 'basil', '')
})
check('the address of the questions opens on them', LAPTOP, async page => {
  await open(page, '#questions')
  await page.waitForTimeout(400)
  const top = await page.evaluate(() => Math.round(document.querySelector('#questions')!.getBoundingClientRect().top))
  same(top >= 0 && top < 400, true, `the questions are at the top (${top})`)
})
check('from wide to tall and back, the visitor stays where they are', LAPTOP, async page => {
  await open(page)
  await visit(page, 'spanish')
  await arrive(page, 'spanish', '')
  await page.setViewportSize({ width: 600, height: 900 })
  await wait(page, 'the tall film', () => document.documentElement.classList.contains('is-tall'))
  await arrive(page, 'spanish', '')
  await page.setViewportSize({ width: 1280, height: 800 })
  await wait(page, 'the wide film', () => !document.documentElement.classList.contains('is-tall'))
  await arrive(page, 'spanish', '')
})
check('nothing sticks out sideways on a very small phone', { ...PHONE, viewport: { width: 320, height: 568 } }, async page => {
  await open(page)
  for (const id of ['top', 'guitar', 'run', 'spanish', 'basil', 'change', 'twinkle', 'questions', 'early']) {
    if (id === 'top') await page.evaluate(() => scrollTo(0, 0))
    else if (id === 'questions') await page.evaluate(() => document.querySelector('#questions')!.scrollIntoView({ behavior: 'instant' }))
    else await visit(page, id)
    await page.waitForTimeout(350)
    same(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && scrollX === 0), true, `${id} fits`)
  }
})
check('close up on a phone, and back', PHONE, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', '')
  await page.locator('.glass.is-on .cover').tap()
  await wait(page, 'the phone close', () => document.querySelector('.stage')!.classList.contains('is-close'))
  await page.waitForTimeout(900)
  const wide = await page.evaluate(() => document.querySelector('.glass.is-close')!.getBoundingClientRect().width / innerWidth)
  same(wide > 0.75, true, `it fills the window (${wide.toFixed(2)})`)
  await page.locator('.close').tap()
  await wait(page, 'the phone back', () => !document.querySelector('.stage')!.classList.contains('is-close'))
  await arrive(page, 'guitar', '')
})
check('less motion: still pictures, live phones, every word', { ...LAPTOP, reducedMotion: 'reduce' }, async page => {
  await open(page)
  same(await page.evaluate(() => document.documentElement.classList.contains('is-still')), true, 'the film stands still')
  await visit(page, 'run')
  await arrive(page, 'run', '')
  await page.waitForTimeout(700)
  same(await page.evaluate(() => getComputedStyle(document.querySelector('#run .poster')!).opacity), '1', 'the picture there')
})
check('less motion: the first picture stays while the page moves on it', { ...LAPTOP, reducedMotion: 'reduce' }, async page => {
  await open(page)
  await page.evaluate(() => scrollTo({ top: 70, behavior: 'instant' }))
  await page.waitForTimeout(500)
  same(await page.evaluate(() => { const el = document.querySelector('#top .poster')!, { top, bottom } = el.getBoundingClientRect(); return [top, bottom === innerHeight, getComputedStyle(el).opacity, getComputedStyle(el).visibility] }), [0, true, '1', 'visible'], 'the picture')
})
check('less motion: after Enter the keyboard is on the phone at the song, not on the one before', { ...LAPTOP, reducedMotion: 'reduce' }, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await page.getByRole('button', { name: 'Add Twinkle Twinkle' }).focus()
  await page.keyboard.press('Enter')
  await arrive(page, 'twinkle', 'First Frets')
  await wait(page, 'the phone in focus', () => !!document.activeElement?.matches('.glass.is-on .ph'))
  await hasSong(page, true)
})
check('without script nothing sticks out on a phone, or is offered that can’t answer', { ...PHONE, javaScriptEnabled: false }, async page => {
  await page.goto(url)
  same(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'the page’s width')
  same(await page.getByRole('button').allInnerTexts(), ['Join'], 'the buttons')
})
check('without script: every heading and the form', { ...LAPTOP, javaScriptEnabled: false }, async page => {
  await page.goto(url)
  const text = await page.locator('main').innerText()
  for (const words of ['I turn into the', 'I notice what you', 'Questions', 'I’m not in the App Store yet.']) if (!text.replace(/\u00a0/g, ' ').includes(words)) throw new Error(`no “${words}”`)
  await page.locator('#email').fill('someone@example.com')
  await page.locator('#early [type=submit]').click()
  await page.waitForLoadState()
  same(new URL(page.url()).hash, '#joined', 'the address after joining')
  same(await page.locator('#joined').isVisible(), true, 'the answer')
})
// ---- windows of other sizes ----
/** How far down the window something is, as a share of its height. */
const down = (page: Page, selector: string, n = 0) => page.evaluate(([s, n]) => document.querySelectorAll(s)[n]!.getBoundingClientRect().top / innerHeight, [selector, n] as const)
for (const [what, selector, n] of [['“I notice”', '.notice h2', 0], ['the first question', 'dt', 0], ['a question near the end', 'dt', 6]] as const) {
  check(`in a window of another size, a reader of ${what} is still there`, LAPTOP, async page => {
    await open(page)
    await page.evaluate(([s, n]) => scrollBy({ top: document.querySelectorAll(s)[n]!.getBoundingClientRect().top - 200, behavior: 'instant' }), [selector, n] as const)
    await page.waitForTimeout(200)
    for (const [width, height] of [[1280, 801], [1280, 760], [1024, 640], [600, 900], [1280, 800]] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(500)
      const is = await down(page, selector, n)
      same(is > 0.15 && is < 0.35, true, `at ${width} by ${height} it is ${is.toFixed(2)} down the window`)
    }
  })
}
for (const [width, height] of [[844, 340], [667, 325], [640, 400], [853, 533], [1440, 560], [1366, 610]] as const) {
  check(`a short window, ${width} by ${height}: nothing is cut off`, { viewport: { width, height } }, async page => {
    await open(page)
    const spans = (selectors: string[]) => page.evaluate(s => s.map(x => { const b = document.querySelector(x)!.getBoundingClientRect(); return [x, Math.round(b.top), Math.round(b.bottom)] as const }), selectors)
    for (const [what, top, bottom] of await spans(['.hero h1', '.lead', '.ask', '.ready'])) if (top < 0 || bottom > height) throw new Error(`${what} is at ${top} to ${bottom}`)
    const [[, , header]] = await spans(['.mark']) as [readonly [string, number, number]], [[, h1]] = await spans(['.hero h1']) as [readonly [string, number, number]]
    same(h1 >= header - 22, true, `the headline (${h1}) is clear of the header (${header})`)
    await page.getByRole('link', { name: 'Join the waitlist' }).click()
    await arrive(page, 'early', '')
    await page.locator('#email').fill('nobody')
    await page.keyboard.press('Enter')
    for (const at of ['at the stop', 'at the end']) {
      await page.waitForTimeout(300)
      for (const [what, top, bottom] of await spans(['.last h2', '.last .bar', '[data-said]'])) if (top < 0 || bottom > height) throw new Error(`${at}, ${what} is at ${top} to ${bottom}`)
      await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))
    }
  })
}
check('the phone brought close is clear of the browser’s own bars', { ...PHONE, viewport: { width: 393, height: 659 } }, async page => {
  await open(page)
  // The stage is as high as the window is without the bars. Here there are none, so it is made higher.
  await page.addStyleTag({ content: '.stage { height: 739px !important }' })
  await page.setViewportSize({ width: 393, height: 660 })
  await page.waitForTimeout(300)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  await page.locator('.glass.is-on .cover').tap()
  await page.waitForTimeout(1000)
  const [bar, height] = await page.evaluate(() => [document.querySelector('.glass.is-close .ph-dock')!.getBoundingClientRect().bottom, innerHeight] as const)
  same(bar <= height, true, `its bar ends at ${bar.toFixed(0)} of ${height}`)
})
check('behind an iPhone’s clock there is the film, not one flat colour', { ...PHONE, viewport: { width: 402, height: 812 }, screen: { width: 402, height: 874 } }, async page => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...a: string[]) => boolean
    CSS.supports = (...a: string[]) => a[0] === '-webkit-touch-callout' || supports(...a)
  })
  await open(page)
  // How WebKit decides it (LocalFrameView::fixedContainerEdges): one colour, if a fixed box as wide as the window and no taller reaches the middle of its top edge. It needn't have a colour of its own or take a click.
  const bars = () => page.evaluate(() => {
    const all = new CSSStyleSheet()
    all.replaceSync('* { pointer-events: auto !important }')
    document.adoptedStyleSheets = [all]
    const found = new Set<string>()
    for (let el of document.elementsFromPoint(innerWidth / 2, 4) as (Element | null)[]) {
      for (; el; el = el.parentElement) {
        const { position, opacity } = getComputedStyle(el), { width, height } = el.getBoundingClientRect()
        if (position === 'fixed' && Number(opacity) > 0.05 && width > innerWidth * 0.9 && height < innerHeight * 1.05) found.add(el.className || el.tagName)
      }
    }
    document.adoptedStyleSheets = []
    return [...found]
  })
  const film = await page.evaluate(() => [...document.querySelectorAll('.stage, .picture')].map(el => el.getBoundingClientRect()).map(({ top, height }) => [top, height]))
  same(film, [[-62, 936], [0, 812]], 'the film’s box and its picture')
  for (const id of ['top', 'guitar', 'run', 'spanish', 'basil', 'change', 'twinkle', 'questions', 'early']) {
    if (id !== 'top') await visit(page, id)
    await page.waitForTimeout(700)
    same(await bars(), [], `at ${id}, what Safari would take for a bar`)
  }
})
check('turned and turned back while the other film is on its way, the first one stays', { ...PHONE, viewport: { width: 844, height: 390 } }, async page => {
  await page.route('**/film/port-*.json', async r => { await Bun.sleep(1200); await r.continue() })
  await open(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(350)
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForTimeout(2200)
  same(await page.evaluate(() => [document.documentElement.classList.contains('is-tall'), document.querySelector<HTMLCanvasElement>('.picture')!.width]), [false, 2560], 'the wide film')
})

for (const [words, id, app, seen] of [['Learn guitar', 'guitar', 'First Frets', ['top', 'guitar']], ['Speak Spanish', 'spanish', 'En Casa', ['run', 'spanish']]] as const) {
  check(`turned on the way after “${words}”, it goes on from there and arrives`, PHONE, async page => {
    await open(page)
    await page.getByRole('button', { name: words }).click()
    await page.waitForTimeout(1500)
    await page.setViewportSize({ width: 844, height: 390 })
    const been = await page.evaluate(async () => {
      const been = new Set<string>()
      for (const until = performance.now() + 3500; performance.now() < until; await new Promise(requestAnimationFrame)) been.add(document.querySelector('.words.is-here')?.closest('.beat')?.id ?? '')
      return [...been].filter(Boolean)
    })
    same(been.filter(x => !(seen as readonly string[]).includes(x)), [], 'other places on the way')
    await arrive(page, id, app)
    await page.setViewportSize({ width: 390, height: 844 })
    await arrive(page, id, app)
  })
}
check('turned while the phone is close, it goes back to where it is by then', PHONE, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  await page.locator('.glass.is-on .cover').tap()
  await page.waitForTimeout(900)
  await page.setViewportSize({ width: 430, height: 932 })
  await page.waitForTimeout(500)
  // Aimed at where it was before, it would jump as soon as it is let go of there.
  const jump = page.evaluate(() => new Promise<number>(done => {
    const el = document.querySelector('.glass.is-close')!, box = () => { const { left, top, width } = el.getBoundingClientRect(); return [left, top, width] }
    let was = box(), after = 0, most = 0
    const look = () => {
      const is = box()
      if (!el.classList.contains('is-close')) {
        most = Math.max(most, ...is.map((v, i) => Math.abs(v - was[i]!)))
        if (++after > 4) return done(most)
      }
      was = is
      requestAnimationFrame(look)
    }
    look()
  }))
  await page.locator('.close').tap()
  const by = await jump
  same(by < 2, true, `it jumps by ${by.toFixed(1)} px`)
})

// ---- coming back ----
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`a reload and Back find the visitor where they were, on ${size}`, options, async page => {
    await open(page)
    await visit(page, 'spanish')
    await arrive(page, 'spanish', 'En Casa')
    await page.reload()
    await arrive(page, 'spanish', 'En Casa')
    await page.evaluate(() => { document.querySelectorAll('dt')[3]!.scrollIntoView({ behavior: 'instant', block: 'center' }) })
    await page.waitForTimeout(200)
    await page.reload()
    await wait(page, 'the film ready', () => /is-moving/.test(document.documentElement.className))
    await page.waitForTimeout(300)
    const is = await down(page, 'dt', 3)
    same(is > 0.4 && is < 0.6, true, `after a reload the question is ${is.toFixed(2)} down the window`)
    await visit(page, 'early')
    await arrive(page, 'early', '')
    await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))
    await page.waitForTimeout(200)
    await page.getByRole('link', { name: 'Privacy' }).click()
    await page.waitForURL('**/privacy')
    await page.goBack()
    await arrive(page, 'early', '')
  })
}
check('Back after a link on the page goes back on the page', LAPTOP, async page => {
  await open(page)
  await page.getByRole('link', { name: 'Questions' }).click()
  await page.waitForTimeout(400)
  same(await down(page, '#questions') < 0.3, true, 'the questions are there')
  await page.goBack()
  await page.waitForTimeout(400)
  same(await page.evaluate(() => scrollY), 0, 'back at the top')
  await page.goForward()
  await page.waitForTimeout(400)
  same(await down(page, '#questions') < 0.3, true, 'and the questions again')
})
check('“Questions” works a second time', LAPTOP, async page => {
  await open(page)
  for (let i = 0; i < 2; i++) {
    await page.getByRole('link', { name: 'Questions' }).click()
    await page.waitForTimeout(400)
    same(await down(page, '#questions') < 0.3, true, `the questions are there after ${i + 1}`)
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
    await page.waitForTimeout(300)
  }
})
check('Back on the way to a stop goes back, and stays there', LAPTOP, async page => {
  await open(page)
  await page.getByRole('link', { name: 'Questions' }).click()
  await page.waitForTimeout(300)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Run a 5K' }).click()
  await page.waitForTimeout(700)
  same(await page.evaluate(() => scrollY > 500), true, 'on the way')
  await page.goBack()
  await page.waitForTimeout(2500)
  same(await page.evaluate(() => scrollY), 0, 'back at the top')
})
check('Back with the phone close lets go of it', PHONE, async page => {
  await open(page)
  await page.evaluate(() => { const a = Object.assign(document.createElement('a'), { href: '#guitar' }); document.body.append(a); a.click(); a.remove() })
  await arrive(page, 'guitar', 'First Frets')
  await page.locator('.glass.is-on .cover').tap()
  await page.waitForTimeout(700)
  await page.goBack()
  await arrive(page, 'top', '')
  same(await page.evaluate(() => [document.querySelector('.stage')!.classList.contains('is-close'), document.documentElement.classList.contains('is-held'), !!document.querySelector('.glass.is-close')]), [false, false, false], 'nothing is held')
})
check('an address with a stop in it holds when the rest of the page comes in late', PHONE, async page => {
  // The first picture holds up the page's load event, after which the browser goes to the address once more.
  await page.route('**/film/**/sea*.{avif,jpg}', async r => { await Bun.sleep(1500); await r.continue() })
  await open(page, '#spanish')
  await arrive(page, 'spanish', 'En Casa')
  await page.waitForTimeout(600)
  same(await at(page), { place: 'spanish', app: 'En Casa' }, 'still there')
})

// ---- a line that is slow, or down ----
check('asked before the film’s list is here, it goes there once it is', LAPTOP, async page => {
  await page.route('**/film/land-*.json', async r => { await Bun.sleep(1500); await r.continue() })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.locator('#need').fill('I want to run a 5K')
  await page.keyboard.press('Enter')
  await arrive(page, 'run', '')
  same(page.url(), url, 'the page wasn’t loaded again')
})
check('a list that fails is asked for again', LAPTOP, async page => {
  let n = 0
  await page.route('**/film/land-*.json', r => (n++ ? r.continue() : r.abort()))
  await open(page)
  await page.getByRole('button', { name: 'Learn guitar' }).click()
  await arrive(page, 'guitar', '')
})
check('a place whose film isn’t here has its picture, its words and its phone', LAPTOP, async page => {
  let isDown = true
  await page.route(/\/film\/land\/(strings|stadium|plates|floor)-.*\.(av1|h264|bin)/, r => (isDown ? r.abort() : r.continue()))
  await open(page)
  await page.getByRole('button', { name: 'Run a 5K' }).click()
  await arrive(page, 'run', 'Bib 5K')
  const isLit = () => { const c = document.querySelector<HTMLCanvasElement>('.picture')!, small = document.createElement('canvas'); small.width = small.height = 8; const x = small.getContext('2d')!; x.drawImage(c, 0, 0, 8, 8); return x.getImageData(0, 0, 8, 8).data.reduce((a, b, i) => (i % 4 < 3 ? a + b : a), 0) / 192 }
  const light = await page.evaluate(isLit)
  same(light > 20, true, `the picture is there (${light.toFixed(0)})`)
  isDown = false
  const [again] = await Promise.all([page.waitForResponse(r => /land\/stadium/.test(r.url()) && r.ok(), { timeout: 8000 })])
  same(again.ok(), true, 'the film is asked for again')
  same(await at(page), { place: 'run', app: 'Bib 5K' }, 'still there')
})
check('at a stop whose film is late the words don’t wait for it', LAPTOP, async page => {
  await page.route(/\/film\/land\/guitar-/, async r => { if (r.request().url().endsWith('.bin')) await Bun.sleep(6000); await r.continue().catch(() => {}) })
  await open(page)
  // The way there is here.
  await midway(page, 'guitar', 120)
  await wait(page, 'the film', () => !document.querySelector('.hero')!.classList.contains('is-here'))
  await page.waitForTimeout(1500)
  await visit(page, 'guitar')
  const began = Date.now()
  await arrive(page, 'guitar', 'First Frets')
  same(Date.now() - began < 1000, true, `it took ${Date.now() - began} ms`)
})
check('a first picture that comes late is shown when it comes, and the words don’t wait', LAPTOP, async page => {
  await page.route(/\/film\/land\/sea-/, async r => { if (r.request().url().endsWith('.bin')) return r.abort(); await Bun.sleep(4500); await r.continue().catch(() => {}) })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await wait(page, 'the film ready', () => document.documentElement.classList.contains('is-moving'))
  await wait(page, 'the first words', () => document.querySelector('.hero')!.classList.contains('is-here'), 500)
  await wait(page, 'the picture', () => { const c = document.querySelector<HTMLCanvasElement>('.picture')!, small = document.createElement('canvas'); small.width = small.height = 8; const x = small.getContext('2d')!; x.drawImage(c, 0, 0, 8, 8); return x.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 < 3 && v > 60) }, 4000)
})
check('without the first picture the words are there all the same', LAPTOP, async page => {
  await page.route(/\/film\/land\/sea-/, r => r.abort())
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await wait(page, 'the film ready', () => document.documentElement.classList.contains('is-moving'))
  await page.waitForTimeout(500)
  same(await page.evaluate(() => { const el = document.querySelector('.hero')!; return [el.classList.contains('is-here'), getComputedStyle(el).opacity] }), [true, '1'], 'the first words')
})
for (const [when, ms] of [['at once', 100], ['while it waits for the film', 1000]] as const) {
  check(`pressed before the film’s list is here and let go of ${when}, it leaves the visitor alone`, LAPTOP, async page => {
    await page.route('**/film/land-*.json', async r => { await Bun.sleep(2000); await r.continue() })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Run a 5K' }).click()
    await page.waitForTimeout(ms)
    await page.mouse.move(600, 400)
    await page.mouse.wheel(0, 40)
    await wait(page, 'the film ready', () => document.documentElement.classList.contains('is-moving'))
    await page.waitForTimeout(1500)
    const y = await page.evaluate(() => scrollY)
    same(y < 200, true, `the page is ${y} px down`)
  })
}
check('a live screen that didn’t come is asked for again, and the picture stands for it meanwhile', LAPTOP, async page => {
  let n = 0
  await page.route('**/live/run/run', r => (n++ ? r.continue() : r.abort()))
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', '')
  await page.waitForTimeout(500)
  same((await at(page)).app, '', 'no empty phone')
  await arrive(page, 'run', 'Bib 5K')
})
check('a decoder that can’t after all: pictures, with every word and every phone', LAPTOP, async page => {
  await page.addInitScript(() => {
    const Real = window.VideoDecoder
    window.VideoDecoder = class { state = 'unconfigured'; constructor(readonly to: VideoDecoderInit) {} configure() { this.state = 'configured' } decode() { setTimeout(() => { this.state = 'closed'; this.to.error(new DOMException('No decoder', 'EncodingError')) }) } async flush() {} reset() {} close() { this.state = 'closed' } static isConfigSupported = Real.isConfigSupported.bind(Real) } as unknown as typeof VideoDecoder
  })
  await open(page)
  await wait(page, 'still pictures', () => document.documentElement.classList.contains('is-still'))
  for (const [id, app] of [['guitar', 'First Frets'], ['spanish', 'En Casa'], ['early', '']] as const) {
    await visit(page, id)
    await arrive(page, id, app)
  }
})
check('a sign-up sent before the film is here is answered on the spot', LAPTOP, async page => {
  await page.route('**/film/land-*.json', async r => { await Bun.sleep(4000); await r.continue() })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.locator('#email').fill('nobody')
  await page.keyboard.press('Enter')
  same(await page.locator('[data-said]').textContent(), 'That email address doesn’t look right.', 'the answer')
  same(page.url(), url, 'the page wasn’t loaded again')
})
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`sent without script, the answer is on the screen on ${size}`, options, async page => {
    for (const [path, id] of [['?wl=bad#wl-bad', 'wl-bad'], ['?joined=1#joined', 'joined']] as const) {
      await open(page, path)
      await arrive(page, 'early', '')
      await page.waitForFunction(id => { const el = document.getElementById(id)!, b = el.getBoundingClientRect(); return b.height > 0 && b.top > 0 && b.bottom < innerHeight && el.checkVisibility({ opacityProperty: true }) }, id, { timeout: 4000 }).catch(() => { throw new Error(`never saw #${id}`) })
    }
  })
}

// ---- hands off, hands on ----
check('the way to the waitlist called off, the keyboard is left alone', LAPTOP, async page => {
  await open(page)
  await page.waitForTimeout(500)
  await page.getByRole('link', { name: 'Join the waitlist' }).click()
  await page.waitForTimeout(500)
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(1500)
  same(await page.evaluate(() => document.activeElement?.id === 'email'), false, 'the field focused')
})
check('Enter held a little long still goes there', LAPTOP, async page => {
  await open(page)
  await page.locator('#need').fill('I want to learn guitar')
  await page.keyboard.down('Enter')
  await page.waitForTimeout(400)
  for (let i = 0; i < 4; i++) {
    await page.keyboard.down('Enter')
    await page.waitForTimeout(80)
  }
  await page.keyboard.up('Enter')
  await arrive(page, 'guitar', 'First Frets')
})
check('the keyboard back from what covers the film: the phone comes into sight', LAPTOP, async page => {
  await open(page)
  await visit(page, 'twinkle')
  await arrive(page, 'twinkle', 'First Frets')
  await page.evaluate(() => { scrollTo({ top: document.querySelector<HTMLElement>('.over')!.offsetTop, behavior: 'instant' }) })
  await page.waitForTimeout(700)
  await page.evaluate(() => document.querySelector<HTMLElement>('.giant [role=tab]')!.focus({ preventScroll: true }))
  await page.keyboard.press('Shift+Tab')
  await page.waitForTimeout(700)
  same(await page.evaluate(() => {
    const el = document.activeElement!, { x, y, width, height } = el.getBoundingClientRect(), there = document.elementFromPoint(x + width / 2, y + height / 2)
    return [!!el.closest('.glass, .words'), el.contains(there)]
  }), [true, true], 'on the phone or beside it, and in sight')
})
check('after Enter the keyboard goes on into the phone', LAPTOP, async page => {
  await open(page)
  await page.getByRole('button', { name: 'Run a 5K' }).focus()
  await page.keyboard.press('Enter')
  await arrive(page, 'run', 'Bib 5K')
  await wait(page, 'the phone in focus', () => !!document.activeElement?.matches('.glass.is-on .ph'))
  const y = await page.evaluate(() => scrollY), been: string[] = []
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Alt+Tab')
    been.push(await page.evaluate(() => (document.activeElement?.closest('.glass') ? document.activeElement.tagName : 'elsewhere')))
    if (been.at(-1) === 'elsewhere') break
    same(await page.evaluate(() => scrollY), y, 'the page stays')
  }
  same(been.filter(x => x !== 'elsewhere').length >= 3, true, `it goes through the phone (${been.join(', ')})`)
})
for (const [what, act] of [
  ['undone', (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.glass.is-on .ph-toast button')].at(-1)!.click())],
  ['left', (page: Page) => visit(page, 'basil')],
] as const) {
  check(`the song ${what} at once doesn’t carry the visitor off`, LAPTOP, async page => {
    await open(page)
    await visit(page, 'change')
    await arrive(page, 'change', 'First Frets')
    await page.evaluate(() => document.querySelector<HTMLElement>('.glass.is-on .ph-face')!.click())
    const idea = page.locator('.glass.is-on .ph-ideas button', { hasText: /twinkle/i })
    await idea.waitFor({ timeout: 5000 })
    await idea.evaluate((b: HTMLElement) => b.click())
    await wait(page, 'the song’s tab', () => !!document.querySelector('.glass.is-on .ph-toast.ph-shown'))
    await act(page)
    await page.waitForTimeout(2600)
    same((await at(page)).place, what === 'left' ? 'basil' : 'change', 'the place')
  })
}
check('a screen nobody sees knows it', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  const frame = page.frames().find(f => f.url().includes('/live/guitar/chords'))!
  await frame.waitForFunction(() => !document.hidden, null, { timeout: 5000 })
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await frame.waitForFunction(() => document.hidden, null, { timeout: 3000 }).catch(() => { throw new Error('the screen still thinks it is seen') })
})

const server = Bun.spawn(['bun', join(site, 'scripts/serve.ts'), String(port)], { stdout: 'ignore', stderr: 'inherit' })
for (let i = 0; i < 50; i++) { if (await fetch(url).then(r => r.ok, () => false)) break; await Bun.sleep(100) }
const browser = await webkit.launch(), began = Date.now()
let failed = 0
async function one([name, options, run]: (typeof checks)[number]) {
  const context = await browser.newContext(options), wrong: string[] = [], from = Date.now()
  // Never a sound, whatever is pressed.
  if (options.javaScriptEnabled !== false) await context.addInitScript(() => {
    const node: object = new Proxy(function () {}, { get: (_, k) => (k === 'currentTime' ? 0 : k === 'state' ? 'running' : k === 'sampleRate' ? 44100 : k === 'getChannelData' ? () => new Float32Array(44100) : k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : node), apply: () => node, set: () => true, construct: () => node })
    for (const k of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext']) (window as unknown as Record<string, unknown>)[k] = function () { return node }
    HTMLMediaElement.prototype.play = async () => {}
  })
  const page = await context.newPage()
  // What was still on its way when a page is left is called off, which WebKit calls this.
  page.on('pageerror', e => { if (!/due to access control checks/.test(e.message)) wrong.push(`error: ${e.message}`) })
  page.on('console', m => { if (m.type() === 'error' && !/api\/waitlist|Failed to load resource/.test(m.text())) wrong.push(`console: ${m.text()}`) })
  page.on('response', r => { if (r.status() >= 400 && !r.url().includes('/api/')) wrong.push(`${r.status()} ${r.url()}`) })
  try {
    await run(page)
    if (wrong.length) throw new Error(wrong.join('; '))
    console.log(`ok    ${name}  ${((Date.now() - from) / 1000).toFixed(1)} s`)
  } catch (e) {
    failed++
    console.log(`FAIL  ${name}\n      ${(e as Error).message.split('\n')[0]}${wrong.length ? `\n      ${wrong.join('\n      ')}` : ''}`)
  } finally { await context.close() }
}
try {
  const queue = [...checks]
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await one(queue.shift()!) }))
} finally {
  await browser.close()
  server.kill()
}
console.log(`${checks.length - failed} of ${checks.length} in ${((Date.now() - began) / 1000).toFixed(0)} s`)
process.exit(failed ? 1 : 0)
