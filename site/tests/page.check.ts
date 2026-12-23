/**
 * The built home page, used the way a visitor would, in Playwright WebKit. Not part of `bun test`:
 * it needs `bun run build` first and takes about a minute.
 *
 *   bun tests/page.check.ts [part of a check's name]
 */
import { join } from 'node:path'
import { webkit, type BrowserContextOptions, type Locator, type Page } from 'playwright'

const site = join(import.meta.dirname, '..'), port = 4300 + Math.floor(Math.random() * 90), url = `http://localhost:${port}/`
const only = process.argv[2] ?? ''

const LAPTOP: BrowserContextOptions = { viewport: { width: 1280, height: 800 } }
const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const STOPS = ['top', 'guitar', 'run', 'spanish', 'basil', 'change', 'notices', 'questions', 'early']

const checks: [name: string, options: BrowserContextOptions, run: (page: Page) => Promise<void>][] = []
const check = (name: string, options: BrowserContextOptions, run: (page: Page) => Promise<void>) => { if (name.includes(only)) checks.push([name, options, run]) }

function same(got: unknown, wanted: unknown, what: string) {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`)
}
const wait = (page: Page, what: string, test: () => unknown, ms = 15_000) => page.waitForFunction(test, null, { timeout: ms }).catch(() => { throw new Error(`never: ${what}`) })
/** Which stop someone is at, the page's colour, and which app is live on the phone. */
const at = (page: Page) => page.evaluate(() => ({ place: document.querySelector('.stop.is-here')?.id ?? '', app: document.querySelector('.glass.is-on .ph:not([hidden])')?.getAttribute('aria-label') ?? '' }))
const arrive = async (page: Page, place: string, app = '') => {
  await page.waitForFunction(([p, a]) => document.querySelector('.stop.is-here')?.id === p && (!a || document.querySelector('.glass.is-on .ph:not([hidden])')?.getAttribute('aria-label') === a), [place, app], { timeout: 9000 })
    .catch(async () => { throw new Error(`never got to ${place} with ${app}, but to ${JSON.stringify(await at(page))}`) })
}
const open = async (page: Page, path = '') => {
  await page.goto(url + path, { waitUntil: 'load' })
  await wait(page, 'the page live', () => document.documentElement.classList.contains('is-live'))
}
const visit = (page: Page, id: string) => page.evaluate(id => { const el = document.getElementById(id)!; scrollTo({ top: el.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' }) }, id)
const colour = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue('--bg'))
const headline = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.line')].map(l => l.lastElementChild!.textContent).join(' '))
/** Whether the live phone has the song's tab. */
const hasSong = (page: Page, isThere: boolean) => page.waitForFunction(is => [...document.querySelectorAll('.glass.is-on .ph:not([hidden]) [role=tab]')].some(t => t.textContent!.includes('Twinkle')) === is, isThere, { timeout: 6000 }).catch(async () => { throw new Error(`the song never ${isThere ? 'came' : 'went'}: ${JSON.stringify(await page.evaluate(() => ({ here: document.querySelector('.is-here')?.id, on: document.querySelector('.glass')!.className, world: document.documentElement.style.getPropertyValue('--bg'), changed: document.querySelector('#change')!.className, phones: [...document.querySelectorAll<HTMLElement>('.ph')].map(p => [p.getAttribute('aria-label'), p.hidden, p.inert, p.className, [...p.querySelectorAll('[role=tab]')].map(t => t.textContent!.trim()).join()]) })))}`) })
/**
 * Presses a button the way someone would: once it has stopped moving, where it is. Playwright's own click tries again
 * while a button moves, and scrolls it to the top of the window by the fourth time, which is the next stop here.
 */
const push = async (page: Page, button: Locator) => {
  await button.scrollIntoViewIfNeeded()
  let was = ''
  for (let k = 0; k < 60; k++) {
    const box = JSON.stringify(await button.boundingBox())
    if (box !== 'null' && box === was) break
    was = box
    await page.waitForTimeout(120)
  }
  const { x, y, width, height } = (await button.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2)
}
/** Presses something on the live phone, wherever the phone is held. */
const press = (page: Page, selector: string, words = '') => page.evaluate(([s, w]) => [...document.querySelectorAll<HTMLElement>(`.glass.is-on .ph:not([hidden]) ${s}`)].find(b => b.textContent!.toLowerCase().includes(w!))!.click(), [selector, words.toLowerCase()])

// ---- the first words ----
check('left alone, it turns into an app by itself, and stops once someone is there', LAPTOP, async page => {
  await open(page)
  await wait(page, 'the first change', () => document.documentElement.style.getPropertyValue('--bg') === '#5A1638')
  await page.waitForTimeout(700)
  same(await headline(page), 'I turn into your guitar teacher.', 'the headline')
  await page.locator('#need').focus()
  await page.waitForTimeout(8000)
  same(await colour(page), '#5A1638', 'the colour after 8 s with someone in the bar')
})
check('asked for in words, the page turns into it on the spot and the phone is live', LAPTOP, async page => {
  await open(page)
  await page.locator('#need').fill('teach me spanish')
  await page.keyboard.press('Enter')
  await arrive(page, 'top', 'En Casa')
  same([await headline(page), await colour(page), await page.evaluate(() => scrollY)], ['I turn into your Spanish tutor.', '#1F45B5', 0], 'the page')
  await wait(page, 'an answer', () => document.querySelector('.answer')!.textContent!.startsWith('Done.'))
})
for (const [n, [words, app, line]] of ([['Learn guitar', 'First Frets', 'guitar teacher'], ['Run a 5K', 'Bib 5K', 'running coach'], ['Keep basil alive', 'Balcony', 'plant sitter']] as const).entries()) {
  check(`the ready one “${words}”`, n ? LAPTOP : PHONE, async page => {
    await open(page)
    await push(page, page.getByRole('button', { name: words }))
    await arrive(page, 'top', app)
    same(await headline(page), `I turn into your ${line}.`, 'the headline')
  })
}
check('“Learn guitar” changes the page within half a second', LAPTOP, async page => {
  await open(page)
  await page.waitForTimeout(500)
  const took = await page.evaluate(() => new Promise<number>(done => {
    const began = performance.now(), look = () => (document.querySelector('.paint i') || performance.now() - began > 4000 ? done(performance.now() - began) : requestAnimationFrame(look))
    document.querySelector<HTMLElement>('[data-go=guitar]')!.click()
    look()
  }))
  same(took < 500, true, `it took ${took.toFixed(0)} ms`)
})
check('something it can’t do here gets an answer, and typing again clears it', LAPTOP, async page => {
  await open(page)
  await page.locator('#need').fill('plan my wedding')
  await page.keyboard.press('Enter')
  await wait(page, 'an answer', () => document.querySelector('.answer')!.textContent!.includes('four apps ready'))
  same(await page.evaluate(() => scrollY), 0, 'the page stays')
  await page.locator('#need').press('Backspace')
  same(await page.locator('.answer').textContent(), '', 'the answer after typing')
})
check('asked before the phone is here, it goes to that part of the page', LAPTOP, async page => {
  await page.route('**/screens/start.webp', async r => { await Bun.sleep(3000); await r.continue().catch(() => {}) })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Speak Spanish' }).click()
  await page.waitForFunction(() => Math.abs(document.querySelector('#spanish')!.getBoundingClientRect().top) < 40, null, { timeout: 2500 }).catch(() => { throw new Error('it went nowhere') })
})

// ---- the stops ----
check('every stop has its colour and its app', LAPTOP, async page => {
  await open(page)
  for (const [id, bg, app] of [['guitar', '#5A1638', 'First Frets'], ['run', '#FF6F9C', 'Bib 5K'], ['spanish', '#1F45B5', 'En Casa'], ['basil', '#14532D', 'Balcony'], ['change', '#F58A1F', 'First Frets'], ['notices', '#CBB5FF', ''], ['questions', '#1D1407', ''], ['early', '#FFD23F', '']] as const) {
    await visit(page, id)
    await arrive(page, id, app)
    same(await colour(page), bg, `the colour at ${id}`)
    if (!app) same((await at(page)).app, '', `no app at ${id}`)
  }
})
check('the app lies exactly on the phone’s glass', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  await page.waitForTimeout(1500)
  const [glass, slot] = await page.evaluate(() => [...document.querySelectorAll('.glass, #run .slot')].map(e => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height } }).sort((a, b) => a.h - b.h)) as [{ x: number, y: number, h: number }, { x: number, y: number, h: number }]
  same([Math.abs(glass.x - slot.x) < 30, Math.abs(glass.y - slot.y) < 30], [true, true], `glass ${JSON.stringify(glass)}, slot ${JSON.stringify(slot)}`)
})
check('Add Twinkle Twinkle, and undo it', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  for (const [words, isThere, bg] of [['Add Twinkle Twinkle', true, '#141C5E'], ['Remove the song', false, '#F58A1F'], ['Add Twinkle Twinkle', true, '#141C5E']] as const) {
    await push(page, page.locator('#change').getByRole('button', { name: words }))
    await hasSong(page, isThere)
    await page.waitForTimeout(500)
    same(await colour(page), bg, `the colour after “${words}”`)
  }
})
check('asked for on the live phone, the page changes too', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await press(page, '.ph-face')
  await page.waitForTimeout(500)
  await press(page, '.ph-ideas button', 'twinkle')
  await hasSong(page, true)
  same(await page.getByRole('heading', { name: 'Now it teaches a' }).isVisible(), true, 'the words')
})
check('the song is still there after a look somewhere else', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await push(page, page.getByRole('button', { name: 'Add Twinkle Twinkle' }))
  await hasSong(page, true)
  await visit(page, 'basil')
  await arrive(page, 'basil', 'Balcony')
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await hasSong(page, true)
  await push(page, page.locator('#change').getByRole('button', { name: 'Remove the song' }))
  await hasSong(page, false)
})
check('taken by its edge the phone turns, and ends with its face to you', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  await page.waitForTimeout(900)
  const box = await page.evaluate(() => { const b = document.querySelector('.glass')!.getBoundingClientRect(); return { x: b.left - 12, y: b.top + b.height / 2 } })
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 160, box.y, { steps: 8 })
  same((await at(page)).app, '', 'the app while it turns')
  await page.mouse.up()
  await arrive(page, 'run', 'Bib 5K')
})

// ---- what there is to play with ----
check('the strings swing when the pointer crosses them', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  await page.waitForTimeout(5500)
  const picture = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.strings canvas')!; return c.toDataURL().length + c.toDataURL().slice(-4000) })
  const still = await picture()
  await page.waitForTimeout(200)
  same(await picture() === still, true, 'at rest they stand still')
  await page.mouse.move(520, 400)
  await page.mouse.move(610, 420, { steps: 5 })
  await page.waitForTimeout(60)
  same(await picture() === still, false, 'crossed, they still stand still')
})
check('each run of the plan can be read, with the keyboard too', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run')
  const range = page.getByRole('slider', { name: 'A run in the plan' })
  await range.focus()
  await page.keyboard.press('End')
  same([await range.getAttribute('aria-valuetext'), await page.locator('.runs .bib b').textContent()], ['Run 27, week 9, day 3. Run 30 minutes without stopping.', '27'], 'the last run')
  await page.keyboard.press('Home')
  same(await range.getAttribute('aria-valuetext'), 'Run 1, week 1, day 1. Run 1 minute, 8 times.', 'the first')
})
check('a plate turns over to its English and back', LAPTOP, async page => {
  await open(page)
  await visit(page, 'spanish')
  await arrive(page, 'spanish')
  await page.waitForTimeout(1200)
  same(await page.locator('.plate').count(), 25, 'plates')
  await arrive(page, 'spanish', 'En Casa')
  await page.getByRole('button', { name: 'Buenos días' }).click()
  const say = page.frames().find(f => f.url().includes('/live/spanish/say'))!
  await say.waitForFunction(() => document.getElementById('main')!.textContent === 'Buenos días', null, { timeout: 4000 }).catch(() => { throw new Error('the phone doesn’t say it') })
  await page.getByRole('button', { name: 'Good morning', pressed: true }).click()
  await page.getByRole('button', { name: 'Buenos días', pressed: false }).waitFor({ timeout: 2000 })
  await page.keyboard.press('ArrowRight')
  same(await page.evaluate(() => document.activeElement!.querySelector('.side')!.textContent), 'Con permiso', 'the next, with an arrow')
})
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`the basil comes up when it is watered, on ${size}`, options, async page => {
    await open(page)
    if (size === 'a laptop') await visit(page, 'basil')
    else await page.locator('.basil').scrollIntoViewIfNeeded()
    await arrive(page, 'basil')
    same(await page.evaluate(() => document.querySelector('.basil')!.classList.contains('is-well')), false, 'well before')
    await page.getByRole('button', { name: 'Water it' }).click()
    await wait(page, 'a basil that is well', () => document.querySelector('.basil')!.classList.contains('is-well'), 4000)
    await visit(page, 'basil')
    await arrive(page, 'basil', 'Balcony')
    await page.frames().find(f => f.url().includes('/live/plants/water'))!.waitForFunction(() => /Watered today/.test(document.body.innerText), null, { timeout: 4000 }).catch(() => { throw new Error('the phone doesn’t know') })
  })
}
check('open Tune three times and it is offered first, then undone', LAPTOP, async page => {
  await open(page)
  await page.locator('.giant').scrollIntoViewIfNeeded()
  const tab = (name: string) => page.locator('.giant .tb').getByRole('tab', { name })
  const order = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.giant .tb-tab')].map(b => ({ n: b.textContent!.trim(), x: b.getBoundingClientRect().left })).sort((a, b) => a.x - b.x).map(b => b.n))
  const was = await order()
  for (let i = 0; i < 3; i++) { if (i) await tab('Chords').click(); await tab('Tune').click() }
  await wait(page, 'an offer', () => document.querySelector('.nudge.is-on p')?.textContent?.includes('Put it first?'))
  await page.getByRole('button', { name: 'Put it first' }).click()
  await page.waitForTimeout(700)
  same((await order())[0], 'Tune', 'the first tab')
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await page.waitForTimeout(700)
  same(await order(), was, 'the tabs after Undo')
})

// ---- the live phone ----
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
for (const colorScheme of ['light', 'dark'] as const) {
  check(`on a ${colorScheme} computer the phone is light until it is asked for dark`, { ...LAPTOP, colorScheme }, async page => {
    await open(page)
    await visit(page, 'run')
    await arrive(page, 'run', 'Bib 5K')
    // This screen has a rule of its own for the dark.
    const isDark = () => page.frames().find(f => f.url().includes('/live/run/run'))!.evaluate(() => getComputedStyle(document.getElementById('b')!).getPropertyValue('--ink') === getComputedStyle(document.documentElement).getPropertyValue('--bg'))
    same(await isDark(), false, 'its dark rule holds')
    await press(page, '.ph-face')
    await page.waitForTimeout(400)
    await press(page, '.ph-ideas button', 'dark')
    await page.waitForTimeout(2200)
    same(await isDark(), true, 'asked for dark, its dark rule holds')
  })
}
check('the run chosen beside the phone is the next one in the app, and in its plan', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  await page.getByRole('slider', { name: 'A run in the plan' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.frames().find(f => f.url().includes('/live/run/run'))!.waitForFunction(() => /Week 1, day 2/i.test(document.body.innerText), null, { timeout: 4000 }).catch(() => { throw new Error('the app is still at the first') })
  await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.glass.is-on .ph:not([hidden]) [role=tab]')].find(t => t.textContent!.includes('Plan'))!.click())
  await wait(page, 'the plan', () => document.querySelector('.glass.is-on .ph:not([hidden]) [role=tab][aria-selected=true]')?.textContent?.includes('Plan'))
  const plan = () => page.frames().find(f => f.url().includes('/live/run/plan'))
  for (let i = 0; i < 40 && !plan(); i++) await page.waitForTimeout(100)
  const frame = plan()!
  await frame.waitForFunction(() => /Torn off\s+2\s+30 min\s.*up next/.test(document.body.innerText), null, { timeout: 5000 }).catch(async () => { throw new Error(`the plan says: ${(await frame.evaluate(() => document.body.innerText)).slice(0, 200)}`) })
})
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
check('close up on a phone, and back', PHONE, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  for (const back of ['the cross', 'Escape']) {
    const [x, y] = await page.evaluate(() => { const b = document.querySelector('.cover')!.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] as const })
    await page.touchscreen.tap(x, y)
    await wait(page, 'the phone close', () => document.documentElement.classList.contains('is-close'))
    await page.waitForTimeout(1300)
    const [wide, bottom, isUsable] = await page.evaluate(() => { const g = document.querySelector<HTMLElement>('.glass')!, b = g.getBoundingClientRect(); return [b.width / innerWidth, b.bottom / innerHeight, !g.inert && g.classList.contains('is-on')] as const })
    same([wide > 0.8, bottom < 1, isUsable], [true, true, true], `it fills the window (${wide.toFixed(2)}, down to ${bottom.toFixed(2)}) and can be used`)
    if (back === 'Escape') await page.keyboard.press('Escape')
    else await page.locator('.close').tap()
    await wait(page, 'the phone back', () => !document.documentElement.classList.contains('is-close'))
    await arrive(page, 'guitar', 'First Frets')
    await page.waitForTimeout(700)
  }
})

// ---- what went wrong once ----
for (const gap of [350, 600, 900]) check(`going on ${gap} ms after coming to a stop, the next one still gets its app`, LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await page.waitForTimeout(gap)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
})
check('held while it turns into another app, it is that app when let go', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  await visit(page, 'run')
  await page.waitForTimeout(120)
  const { x, y } = await page.evaluate(() => { const b = document.querySelector('#run .slot')!.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 60, y, { steps: 5 })
  await page.waitForTimeout(120)
  await page.mouse.up()
  await arrive(page, 'run', 'Bib 5K')
})
check('with less motion, a drag beside the phone leaves its app alone', { ...LAPTOP, reducedMotion: 'reduce' }, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  const box = await page.evaluate(() => { const b = document.querySelector('.glass')!.getBoundingClientRect(); return { x: b.right + 8, y: b.top + b.height / 2 } })
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 80, box.y, { steps: 6 })
  await page.mouse.up()
  same((await at(page)).app, 'First Frets', 'the app')
})
check('with less motion and a slow app, moving on still ends with the right one', { ...LAPTOP, reducedMotion: 'reduce' }, async page => {
  await page.route('**/live/guitar/**', async r => { await Bun.sleep(2500); await r.continue().catch(() => {}) })
  await open(page)
  await visit(page, 'guitar')
  await page.waitForTimeout(900)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
})
check('a stroke over the strings beside the phone doesn’t turn it', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  const box = await page.evaluate(() => { const b = document.querySelector('.glass')!.getBoundingClientRect(); return { x: b.right + 26, y: b.top + b.height / 2 } })
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 120, box.y, { steps: 6 })
  same([(await at(page)).app, await page.evaluate(() => document.documentElement.classList.contains('is-turning'))], ['First Frets', false], 'the app, and whether it turns')
  await page.mouse.up()
})
check('someone using the phone isn’t interrupted by the next app', LAPTOP, async page => {
  await open(page)
  await arrive(page, 'top', 'First Frets')
  const box = await page.evaluate(() => { const b = document.querySelector('.glass')!.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })
  await page.mouse.move(box.x, box.y, { steps: 4 })
  await page.waitForTimeout(7000)
  same(await at(page), { place: 'top', app: 'First Frets' }, 'after 7 s')
})
check('asking while it is showing itself off is heard, and what is being written stays', LAPTOP, async page => {
  const sending = () => wait(page, 'its own turn', () => document.querySelector('.ask')!.classList.contains('is-sent'))
  await open(page)
  await sending()
  await page.getByRole('button', { name: 'Keep basil alive' }).click()
  await arrive(page, 'top', 'Balcony')
  await page.reload()
  await sending()
  await page.locator('#need').click()
  await page.keyboard.type('I want to spea')
  await page.waitForTimeout(1600)
  same(await page.locator('#need').inputValue(), 'I want to spea', 'the words')
})
check('on a phone it says so when it can’t', PHONE, async page => {
  await open(page)
  await page.locator('#need').fill('I want to bake bread')
  await page.keyboard.press('Enter')
  await wait(page, 'an answer to see', () => { const a = document.querySelector('.answer')!, b = a.getBoundingClientRect(); return a.textContent!.includes('four apps ready') && b.height > 20 && b.top > 0 && b.bottom < innerHeight })
})
check('close up, the app stays as it was left and nothing behind it can be reached', PHONE, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  await page.locator('.cover').evaluate((b: HTMLElement) => b.click())
  await page.waitForTimeout(700)
  const look = () => page.evaluate(() => ({ role: document.querySelector('.stage')!.getAttribute('role'), behind: [...document.querySelectorAll<HTMLElement>('header, .stop')].some(e => !e.inert), focus: document.activeElement!.className, tab: document.querySelector('.glass.is-on .ph:not([hidden]) [aria-selected=true]')?.textContent?.trim() }))
  same(await look(), { role: 'dialog', behind: false, focus: 'ph', tab: 'Chords' }, 'close')
  await press(page, '[role=tab]', 'tune')
  await page.waitForTimeout(300)
  await page.locator('.close').tap()
  await page.waitForTimeout(700)
  const { role, behind, focus, tab } = await look()
  same([role, behind, focus.startsWith('cover'), tab], [null, true, true, 'Tune'], 'back')
})
check('a finger along the runs is followed, and one going down the page isn’t the phone’s', PHONE, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  const drag = (selector: string, dx: number, dy: number) => page.evaluate(([s, dx, dy]) => {
    const el = document.querySelector(s as string)!, b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
    const at = (type: string, k: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: type === 'pointerup' ? 0 : 1, clientX: x + (dx as number) * k, clientY: y + (dy as number) * k }))
    at('pointerdown', 0)
    for (let k = 1; k <= 8; k++) at('pointermove', k / 8)
    const isTurning = document.documentElement.classList.contains('is-turning')
    at('pointerup', 1)
    return isTurning
  }, [selector, dx, dy])
  same(await drag('.cover', 14, -70), false, 'turning, going up the page')
  same((await at(page)).app, 'Bib 5K', 'the app')
  same(await drag('.cover', 70, -8), true, 'turning, going across')
  await drag('.runs', 150, 0)
  same(Number(await page.locator('.runs .bib b').textContent()) > 20, true, `the run is ${await page.locator('.runs .bib b').textContent()}`)
})
check('its things taken from it, the drawing comes back as it was', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  await page.evaluate(() => { const gl = document.querySelector<HTMLCanvasElement>('.stage > canvas')!.getContext('webgl2')!, x = gl.getExtension('WEBGL_lose_context')!; x.loseContext(); setTimeout(() => x.restoreContext(), 600) })
  await wait(page, 'the app off a phone that isn’t there', () => !document.querySelector('.glass.is-on'))
  await arrive(page, 'guitar', 'First Frets')
  // And when it doesn't come back, there is a flat phone.
  await page.evaluate(() => document.querySelector<HTMLCanvasElement>('.stage > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await wait(page, 'a flat phone', () => document.querySelector('.stage > .flat') !== null)
  await arrive(page, 'guitar', 'First Frets')
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
})
check('any way of asking for the song changes the page', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await press(page, '.ph-face')
  await page.waitForTimeout(400)
  await page.evaluate(() => { const f = document.querySelector<HTMLInputElement>('.glass.is-on .ph:not([hidden]) .ph-field')!; f.value = 'Put Twinkle first'; f.dispatchEvent(new Event('input', { bubbles: true })); f.form!.requestSubmit() })
  await hasSong(page, true)
  await wait(page, 'the page changed', () => document.querySelector('#change')!.classList.contains('is-changed'))
})
/** What the app on the phone shows. */
const shows = (page: Page, path: string, what: RegExp) => page.frames().find(f => f.url().includes(path))!.waitForFunction(([s, f]) => new RegExp(s!, f).test(document.body.innerText), [what.source, what.flags], { timeout: 4000 })
  .catch(async () => { throw new Error(`the app never showed ${what}, but ${JSON.stringify((await page.frames().find(f => f.url().includes(path))!.locator('body').innerText()).slice(0, 160))}`) })
/** Takes the phone by its edge and lets go of it again. */
const turn = async (page: Page) => {
  const box = await page.evaluate(() => { const b = document.querySelector('.glass')!.getBoundingClientRect(); return { x: b.right + 5, y: b.top + b.height / 2 } })
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 40, box.y, { steps: 6 })
  await page.waitForTimeout(120)
  await page.mouse.up()
}
check('a run that is going isn’t stopped by the pointer leaving over the bars', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  const frame = page.frames().find(f => f.url().includes('/live/run/run'))!
  await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, [role=button], [onclick]')].find(b => /\d:\d\d/.test(b.innerText))!.click())
  await shows(page, '/live/run/run', /to pause/i)
  const box = (await page.locator('.runs').boundingBox())!
  await page.mouse.move(box.x + box.width - 4, box.y + box.height - 60)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 60, { steps: 10 })
  await page.waitForTimeout(300)
  same(Number(await page.locator('.runs .bib b').textContent()) > 8, true, 'the number beside the phone moved')
  await shows(page, '/live/run/run', /week 1, day 1[^]*to pause/i)
})
check('turned by its edge, the app is as it was left', LAPTOP, async page => {
  await open(page)
  await visit(page, 'run')
  await arrive(page, 'run', 'Bib 5K')
  const box = (await page.locator('.runs').boundingBox())!
  await page.mouse.move(box.x + box.width * (9.5 / 27), box.y + box.height - 20)
  await shows(page, '/live/run/run', /week 4, day 1/i)
  await press(page, '[role=tab]', 'plan')
  await turn(page)
  await wait(page, 'the app off while it turns', () => !document.querySelector('.glass.is-on'))
  await arrive(page, 'run', 'Bib 5K')
  same(await page.evaluate(() => document.querySelector('.glass.is-on .ph:not([hidden]) [aria-selected=true]')!.textContent!.trim()), 'Plan', 'the tab')
  await press(page, '[role=tab]', 'run')
  await shows(page, '/live/run/run', /week 4, day 1/i)
})
check('Remove the song takes the song away and nothing else, even while she is thinking', LAPTOP, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await push(page, page.getByRole('button', { name: 'Add Twinkle Twinkle' }))
  await hasSong(page, true)
  await press(page, '.ph-face')
  await page.waitForTimeout(400)
  await press(page, '.ph-ideas button', 'dark')
  await page.waitForTimeout(150)
  await push(page, page.getByRole('button', { name: 'Remove the song' }))
  await hasSong(page, false)
  await wait(page, 'the first words back', () => !document.querySelector('#change')!.classList.contains('is-changed'))
  await press(page, '.ph-face')
  await wait(page, 'light to be offered, so it is still dark', () => [...document.querySelectorAll('.glass.is-on .ph:not([hidden]) .ph-ideas button')].some(b => /light/i.test(b.textContent!)))
})
check('watering the basil leaves the other pots in the app', LAPTOP, async page => {
  await open(page)
  await visit(page, 'basil')
  await arrive(page, 'basil', 'Balcony')
  // As a screen saves it.
  await page.frames().find(f => f.url().includes('/live/plants/water'))!.evaluate(() => {
    const pots = [{ id: 'basil', name: 'Basil', kind: 'Basil', days: 1, lastWatered: null }, { id: 'other', name: 'By the door', kind: 'Basil', days: 1, lastWatered: null }]
    parent.postMessage(JSON.stringify({ t: 'save', data: { pots } }), '*')
  })
  await page.waitForTimeout(200)
  await page.locator('.water').click()
  await press(page, '[role=tab]', 'pots')
  await page.waitForTimeout(16_000)
  await shows(page, '/live/plants/pots', /by the door/i)
})
check('turned on its side while it is close up, the app stays as it is', PHONE, async page => {
  await open(page)
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await page.locator('.cover').evaluate((b: HTMLElement) => b.click())
  await page.waitForTimeout(500)
  await press(page, '[role=tab]', 'tune')
  await page.evaluate(() => { const been: string[] = []; Object.assign(window, { been }); for (const s of document.querySelectorAll('.stop')) new MutationObserver(() => { if (s.classList.contains('is-here')) been.push(s.id) }).observe(s, { attributeFilter: ['class'] }) })
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForTimeout(900)
  same(await page.evaluate(() => ({ been: (window as unknown as { been: string[] }).been, tab: document.querySelector('.glass.is-on .ph:not([hidden]) [aria-selected=true]')?.textContent?.trim(), focus: document.activeElement!.className })), { been: [], tab: 'Tune', focus: 'ph' }, 'after turning')
  await page.locator('.close').click()
  await page.waitForTimeout(500)
  same((await at(page)).place, 'change', 'the stop')
})
check('the name fits the page when its letters come late', LAPTOP, async page => {
  await page.route('**/*.woff2', async r => { await Bun.sleep(2500); await r.continue().catch(() => {}) })
  await open(page)
  await visit(page, 'early')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800)
  const { left, right } = await page.evaluate(() => { const b = [...document.querySelector('.huge')!.children].map(e => e.getBoundingClientRect()); return { left: b[0]!.left, right: innerWidth - b.at(-1)!.right } })
  same([left > 20 && left < 90, right > 0 && right < 90], [true, true], `the name, ${left.toFixed()} from the left and ${right.toFixed()} from the right`)
})
check('a song added before the live phone is here is still there when it comes', LAPTOP, async page => {
  await page.route('**/screens/start.webp', async r => { await Bun.sleep(3000); await r.continue().catch(() => {}) })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await visit(page, 'change')
  await push(page, page.getByRole('button', { name: 'Add Twinkle Twinkle' }))
  await wait(page, 'the page live', () => document.documentElement.classList.contains('is-live'))
  await arrive(page, 'change', 'First Frets')
  await hasSong(page, true)
  same(await page.evaluate(() => [document.querySelector('#change')!.classList.contains('is-changed'), document.documentElement.style.getPropertyValue('--bg')]), [true, '#141C5E'], 'the page')
})
check('two asked for in a row: no old words come back, and every word ends in the last colour', LAPTOP, async page => {
  await open(page)
  const back = await page.evaluate(async () => {
    const press = (go: string) => document.querySelector<HTMLElement>(`[data-go=${go}]`)!.click(), rest = (ms: number) => new Promise(done => setTimeout(done, ms))
    const hole = (el: Element) => Number(/transparent ([\d.]+)px|rgba\(0, 0, 0, 0\) ([\d.]+)px/.exec(getComputedStyle(el).maskImage)?.slice(1).find(Boolean) ?? 0)
    const first = document.querySelector('.line')!.firstElementChild!
    let most = 0, worst = 0, isOver = false
    const look = () => { if (first.isConnected) { const r = hole(first); worst = Math.max(worst, most - r); most = Math.max(most, r) } if (!isOver) requestAnimationFrame(look) }
    look()
    press('guitar')
    await rest(450)
    press('run')
    await rest(2200)
    isOver = true
    return { most, worst }
  })
  same([back.most > 100, back.worst < 2], [true, true], `the hole in the first line ${JSON.stringify(back)}`)
  same(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.mark, .lead, .line > :last-child')].slice(0, 5).map(e => [getComputedStyle(e).color, e.classList.contains('is-inking')].join())), Array(5).fill('rgb(58, 8, 32),false'), 'the words')
})
check('what is said beside her keeps its old colour until the new one is under it', LAPTOP, async page => {
  await open(page)
  const seen = await page.evaluate(() => new Promise<string>(done => {
    const lead = document.querySelector<HTMLElement>('.lead')!, look = () => (lead.classList.contains('is-inking') ? done(lead.style.backgroundImage) : requestAnimationFrame(look))
    document.querySelector<HTMLElement>('[data-go=guitar]')!.click()
    look()
  }))
  same([/^radial-gradient\([^#]*(rgb\(255, 234, 242\)|#FFEAF2)/i.test(seen), /linear-gradient\((rgb\(29, 20, 7\)|#1D1407)/i.test(seen)], [true, true], `new inside, old outside: ${seen}`)
})
check('the number over the runs never covers the words', LAPTOP, async page => {
  await open(page)
  for (const [width, height] of [[1024, 768], [1280, 720], [1366, 650], [1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(400)
    await visit(page, 'run')
    await arrive(page, 'run')
    await page.waitForTimeout(900)
    const over = await page.evaluate(() => {
      const bib = document.querySelector<HTMLElement>('.bib')!, range = document.querySelector<HTMLInputElement>('.runs input')!, bad: number[] = []
      bib.style.transition = 'none'
      const words = [...document.querySelectorAll('#run .words > :is(h2, p)')].map(p => { const r = document.createRange(); r.selectNodeContents(p); return [...r.getClientRects()] }).flat()
      for (let n = 1; n <= 27; n++) {
        range.value = String(n)
        range.dispatchEvent(new Event('input'))
        const b = bib.getBoundingClientRect()
        if (words.some(w => b.left < w.right && b.right > w.left && b.top < w.bottom - 3 && b.bottom > w.top)) bad.push(n)
      }
      return bad
    })
    same(over, [], `runs whose number lies over the words at ${width} by ${height}`)
  }
})
check('going on just as the window changes size isn’t undone', LAPTOP, async page => {
  await open(page)
  await page.setViewportSize({ width: 1100, height: 780 })
  await visit(page, 'basil')
  await arrive(page, 'basil')
  same(Math.abs(await page.evaluate(() => document.querySelector('#basil')!.getBoundingClientRect().top)) < 200, true, 'still there')
})
check('from its side to upright the plates get their own size', { ...PHONE, viewport: { width: 844, height: 390 } }, async page => {
  await open(page)
  await visit(page, 'spanish')
  await arrive(page, 'spanish', 'En Casa')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(500)
  same(await page.evaluate(() => Math.round(document.querySelector<HTMLElement>('.plate')!.offsetWidth)) > 78, true, 'plates as large as on an upright phone')
})
check('its things taken from it while nobody looks, there is a phone again after', LAPTOP, async page => {
  await open(page)
  await visit(page, 'guitar')
  await arrive(page, 'guitar', 'First Frets')
  const hide = (is: boolean) => page.evaluate(is => { Object.defineProperty(document, 'hidden', { value: is, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }, is)
  await hide(true)
  await page.evaluate(() => document.querySelector<HTMLCanvasElement>('.stage > canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await page.waitForTimeout(3000)
  await hide(false)
  await wait(page, 'a flat phone', () => document.querySelector('.stage > .flat') !== null)
  await arrive(page, 'guitar', 'First Frets')
})
check('what there is to play with stays with the phone until the colour changes', LAPTOP, async page => {
  await open(page)
  for (const [id, toy, next] of [['guitar', '.strings', 'run'], ['run', '.runs', 'spanish'], ['basil', '.basil', 'change']] as const) {
    await visit(page, id)
    await arrive(page, id)
    await page.evaluate(id => scrollTo({ top: document.getElementById(id)!.getBoundingClientRect().top + scrollY - innerHeight * 0.55, behavior: 'instant' }), next)
    await page.waitForTimeout(300)
    same([(await at(page)).place, await page.evaluate(s => Math.round(document.querySelector(s)!.getBoundingClientRect().bottom - innerHeight), toy)], [id, 0], `${toy} at the foot of the window`)
  }
})
check('the keyboard going to a toy out of sight goes to its stop', LAPTOP, async page => {
  await open(page)
  await page.locator('.runs input').focus()
  await arrive(page, 'run', 'Bib 5K')
})
check('with the keyboard the phone can be used where it stands, and left again', LAPTOP, async page => {
  await open(page)
  for (const [id, words, app] of [['guitar', 'Use the guitar app', 'First Frets'], ['basil', 'Use the plant app', 'Balcony']] as const) {
    await visit(page, id)
    await arrive(page, id, app)
    const use = page.locator(`#${id}`).getByRole('button', { name: words })
    await use.focus()
    await page.keyboard.press('Enter')
    same(await page.evaluate(() => document.activeElement!.getAttribute('aria-label')), app, 'what has the keyboard')
    await page.keyboard.press('Escape')
    same(await use.evaluate(b => b === document.activeElement), true, 'back on the button')
  }
  await visit(page, 'change')
  await arrive(page, 'change', 'First Frets')
  await page.getByRole('button', { name: 'Add Twinkle Twinkle' }).focus()
  await page.keyboard.press('Enter')
  await wait(page, 'the other button with the keyboard', () => document.activeElement?.textContent === 'Remove the song')
  same(await page.locator('[data-told]').textContent(), 'The song was added.', 'what is told')
})
check('if the drawing never comes, the page still answers', LAPTOP, async page => {
  await page.route(/_astro\/(show|scene)\.[^/]*js/, r => r.abort())
  await page.goto(url, { waitUntil: 'load' })
  same(await page.locator('.ghost').textContent(), 'I want to learn guitar', 'the bar')
  await push(page, page.getByRole('button', { name: 'Add Twinkle Twinkle' }))
  same([await page.getByRole('heading', { name: 'Now it teaches a' }).isVisible(), await page.locator('#change .slot img').getAttribute('src')], [true, '/screens/night.webp'], 'the song')
})
for (const [w, h] of [[427, 240], [640, 320], [844, 340], [320, 568]] as const) check(`at ${w} by ${h} nothing to press is off the page`, { viewport: { width: w, height: h } }, async page => {
  await open(page)
  await page.waitForTimeout(400)
  same(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main :is(a, button, input:not(.trap))')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 1 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.stage, .nudge') && (b.left < -2 || b.right > innerWidth + 2) }).map(e => e.textContent || e.id)), [], 'off the page')
})

// ---- the waitlist ----
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`the waitlist: the form answers on ${size}`, options, async page => {
    await open(page)
    await page.getByRole('link', { name: 'Join the waitlist' }).click()
    await arrive(page, 'early')
    await wait(page, 'the field focused', () => document.activeElement?.id === 'email')
    const said = (words: string) => page.waitForFunction(w => document.querySelector('[data-said]')!.textContent === w, words, { timeout: 8000 }).catch(async () => { throw new Error(`it says “${await page.locator('[data-said]').textContent()}”, not “${words}”`) })
    await page.locator('#email').fill('nobody')
    await page.keyboard.press('Enter')
    await said('That doesn’t look like an email address.')
    same(await page.locator('#email').getAttribute('aria-invalid'), 'true', 'the field is marked')
    await page.locator('#email').fill('someone@example.com')
    await page.keyboard.press('Enter')
    await said('You’re on the list.')
    // The tick comes up first: pressed on its way, Playwright scrolls the page to get at it.
    await page.waitForTimeout(900)
    await page.locator('.last [type=submit]').click()
    await said('You’re already on the list.')
    const box = await page.evaluate(() => { const a = document.querySelector('[data-said]')!.getBoundingClientRect(), f = document.querySelector('footer')!.getBoundingClientRect(); return { bottom: a.bottom, window: innerHeight, isOver: a.bottom > f.top && f.top < innerHeight && a.right > f.left && a.width > 0 && f.top < a.bottom } })
    same(box.bottom < box.window, true, `the answer is on the screen (${JSON.stringify(box)})`)
  })
}
for (const [size, options] of [['a laptop', LAPTOP], ['a laptop, with less motion', { ...LAPTOP, reducedMotion: 'reduce' }]] as const) {
  check(`joining shows in the bar on ${size}`, options, async page => {
    await open(page)
    await visit(page, 'early')
    await arrive(page, 'early')
    await page.waitForTimeout(500)
    await page.locator('#email').fill('someone@example.com')
    const look = () => page.evaluate(() => {
      const button = document.querySelector('.last [type=submit]')!.getBoundingClientRect(), isIn = (el: Element) => { const a = el.getBoundingClientRect(); return a.height > 0 && Math.abs(a.top + a.height / 2 - button.top - button.height / 2) < 3 }
      return { words: [...document.querySelectorAll('.last [type=submit] span')].some(isIn), tick: isIn(document.querySelector('.last [type=submit] svg')!), isFull: new DOMMatrix(getComputedStyle(document.querySelector('.last .bar-warm')!, '::before').transform).a > 1 }
    })
    same(await look(), { words: true, tick: false, isFull: false }, 'before')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1500)
    same(await look(), { words: false, tick: true, isFull: true }, 'after')
  })
}
check('offline, the address stays in the box', LAPTOP, async page => {
  await open(page)
  await page.getByRole('link', { name: 'Join the waitlist' }).click()
  await arrive(page, 'early')
  await page.route('**/api/waitlist', r => r.abort())
  await page.locator('#email').fill('someone@example.com')
  await page.keyboard.press('Enter')
  await wait(page, 'a reason', () => /went wrong|offline/.test(document.querySelector('[data-said]')!.textContent!))
  same(await page.locator('#email').inputValue(), 'someone@example.com', 'the address')
})
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`sent without script, the answer is on the screen on ${size}`, options, async page => {
    for (const [path, id] of [['?wl=bad#wl-bad', 'wl-bad'], ['?joined=1#joined', 'joined']] as const) {
      await open(page, path)
      await arrive(page, 'early')
      await page.waitForFunction(id => { const el = document.getElementById(id)!, b = el.getBoundingClientRect(); return b.height > 0 && b.top > 0 && b.bottom < innerHeight && el.checkVisibility({ opacityProperty: true }) }, id, { timeout: 4000 }).catch(() => { throw new Error(`never saw #${id}`) })
    }
  })
}

// ---- getting about ----
check('the keyboard alone gets everywhere', LAPTOP, async page => {
  await open(page)
  const seen: string[] = []
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press('Alt+Tab') // WebKit's own key for every link and button
    const now = await page.evaluate(async () => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return ''
      const isSeen = () => { const box = el.getBoundingClientRect(); return box.width > 0 && box.bottom > 0 && box.top < innerHeight && (el.matches('.runs input') || el.checkVisibility({ opacityProperty: true })) }
      for (let i = 0; i < 40 && !isSeen(); i++) await new Promise(done => setTimeout(done, 50))
      const near = el.closest('.stop, header'), name = el.getAttribute('aria-label') ?? el.textContent!.trim().slice(0, 30)
      return `${near?.id || near?.tagName || ''}|${name || el.id}|${isSeen() ? 'seen' : 'NOT SEEN'}`
    })
    if (now && !seen.includes(now)) seen.push(now)
    if (now.includes('Privacy')) break
  }
  if (process.env.SAY) console.log(seen.join('\n'))
  same(seen.filter(s => s.endsWith('NOT SEEN')), [], 'focused but out of sight')
  for (const x of ['Elpis', 'Go', 'Learn guitar', 'A run in the plan', 'Mucho gusto', 'Water it', 'Add Twinkle Twinkle', 'Join the waitlist', 'Privacy']) if (!seen.some(s => s.includes(x))) throw new Error(`never reached ${x}: ${seen.join(', ')}`)
})
for (const id of ['basil', 'questions']) check(`an address with #${id} in it opens there`, LAPTOP, async page => {
  await open(page, `#${id}`)
  await arrive(page, id)
  const top = await page.evaluate(id => document.getElementById(id)!.getBoundingClientRect().top, id)
  same(Math.abs(top) < 4, true, `its top is at the top (${top})`)
})
for (const [size, options] of [['a laptop', LAPTOP], ['a phone', PHONE]] as const) {
  check(`nothing out of sight takes a press, on ${size}`, options, async page => {
    await open(page)
    for (const id of ['top', 'guitar', 'spanish', 'basil', 'change', 'early']) {
      await visit(page, id)
      await arrive(page, id)
      await page.waitForTimeout(1300)
      const hidden = await page.evaluate(() => {
        const found = new Set<string>()
        for (let y = 6; y < innerHeight; y += 12) for (let x = 6; x < innerWidth; x += 12) {
          const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('a, button, input, form')
          if (el && !el.matches('.runs input') && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) found.add(el.textContent!.trim() || el.id)
        }
        return [...found]
      })
      same(hidden, [], `pressed at ${id}`)
    }
  })
}

// ---- windows of other sizes ----
for (const [size, options] of [['a very small phone', { ...PHONE, viewport: { width: 320, height: 568 } }], ['a phone', PHONE], ['a tablet', { viewport: { width: 820, height: 1180 } }], ['a wide screen', { viewport: { width: 1920, height: 1080 } }]] as const) {
  check(`nothing sticks out sideways or lies over the words on ${size}`, options, async page => {
    await open(page)
    for (const id of STOPS) {
      await visit(page, id)
      await arrive(page, id)
      await page.waitForTimeout(250)
      same(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && scrollX === 0), true, `${id} fits`)
      const over = await page.evaluate(id => {
        const slot = document.querySelector(`#${id} .slot`)?.getBoundingClientRect()
        if (!slot || id === 'early') return []
        return [...document.querySelectorAll(`#${id} :is(.words p, .act, .says p, .plate, .water)`)].filter(el => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return b.width > 0 && b.right > slot.left + 4 && b.left < slot.right - 4 && b.bottom > slot.top + 4 && b.top < slot.bottom - 4 }).map(el => el.textContent!.slice(0, 30))
      }, id)
      same(over, [], `under the phone at ${id}`)
    }
  })
}
/** How far down the window something is, as a share of its height. */
const down = (page: Page, selector: string, n = 0) => page.evaluate(([s, n]) => document.querySelectorAll(s)[n]!.getBoundingClientRect().top / innerHeight, [selector, n] as const)
for (const [what, selector, n] of [['“I notice”', '.notice h2', 0], ['the first question', 'dt', 0], ['a question near the end', 'dt', 6]] as const) {
  check(`in a window of another size, a reader of ${what} is still there`, LAPTOP, async page => {
    await open(page)
    await page.evaluate(([s, n]) => scrollBy({ top: document.querySelectorAll(s)[n]!.getBoundingClientRect().top - 185, behavior: 'instant' }), [selector, n] as const)
    await page.waitForTimeout(200)
    for (const [width, height] of [[1280, 801], [1280, 760], [1024, 640], [600, 900], [1280, 800]] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(500)
      const is = await down(page, selector, n)
      same(is > 0.1 && is < 0.45, true, `at ${width} by ${height} it is ${is.toFixed(2)} down the window`)
    }
  })
}
for (const [width, height] of [[844, 340], [667, 325], [853, 533], [1440, 560], [1366, 610], [1280, 680], [1440, 760]] as const) {
  check(`a short window, ${width} by ${height}: nothing is cut off`, { viewport: { width, height } }, async page => {
    await open(page)
    const spans = (selectors: string[]) => page.evaluate(s => s.map(x => { const b = document.querySelector(x)!.getBoundingClientRect(); return [x, Math.round(b.top), Math.round(b.bottom)] as const }), selectors)
    const header = (await spans(['.mark']))[0]![2]
    for (const [what, top, bottom] of await spans(['.hero .lines', '.lead', '.ask', '.ready'])) if (top < header - 26 || bottom > height) throw new Error(`${what} is at ${top} to ${bottom}`)
    for (const id of ['guitar', 'run', 'spanish', 'basil', 'change']) {
      await visit(page, id)
      await arrive(page, id)
      await page.waitForTimeout(1100)
      for (const [what, top, bottom] of await spans([`#${id} h2`, `#${id} .words p`])) if (top < 0 || bottom > height) throw new Error(`${what} is at ${top} to ${bottom}`)
    }
    await visit(page, 'early')
    await arrive(page, 'early')
    await page.locator('#email').fill('nobody')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1100)
    for (const [what, top, bottom] of await spans(['.last h2', '.last .bar', '[data-said]'])) if (top < 0 || bottom > height) throw new Error(`${what} is at ${top} to ${bottom}`)
  })
}

// ---- less of everything ----
check('less motion: every stop, every word and every live phone, and nothing moves by itself', { ...LAPTOP, reducedMotion: 'reduce' }, async page => {
  await open(page)
  await page.waitForTimeout(5000)
  same(await colour(page), '#FFD23F', 'the colour, left alone')
  for (const [id, app] of [['guitar', 'First Frets'], ['spanish', 'En Casa'], ['change', 'First Frets'], ['early', '']] as const) {
    await visit(page, id)
    await arrive(page, id, app)
    same(await page.locator(`#${id} h2`).evaluate(el => getComputedStyle(el).opacity), '1', `the words at ${id}`)
  }
})
check('without drawing in depth: a flat phone, and all of it still works', LAPTOP, async page => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) { return String(a[0]).startsWith('webgl') ? null : real.apply(this, a) } as typeof HTMLCanvasElement.prototype.getContext
  })
  await page.goto(url)
  await wait(page, 'a flat phone', () => !!document.querySelector('.is-live .flat img'))
  await page.getByRole('button', { name: 'Run a 5K' }).click()
  await arrive(page, 'top', 'Bib 5K')
  await visit(page, 'spanish')
  await arrive(page, 'spanish', 'En Casa')
})
check('without script nothing sticks out on a phone, or is offered that can’t answer', { ...PHONE, javaScriptEnabled: false }, async page => {
  await page.goto(url)
  same(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'the page’s width')
  same(await page.getByRole('button').allInnerTexts(), ['Join'], 'the buttons')
})
check('without script: every heading and the form', { ...LAPTOP, javaScriptEnabled: false }, async page => {
  await page.goto(url)
  const text = await page.locator('main').innerText()
  for (const words of ['I turn into the', 'I notice your', 'Questions', 'I’m not in the App Store yet.']) if (!text.replace(/\u00a0/g, ' ').includes(words)) throw new Error(`no “${words}”`)
  await page.locator('#email').fill('someone@example.com')
  await page.locator('#early [type=submit]').click()
  await page.waitForLoadState()
  same(new URL(page.url()).hash, '#joined', 'the address after joining')
  same(await page.locator('#joined').isVisible(), true, 'the answer')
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
