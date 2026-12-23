# The website

One page that plays a film as you scroll and stops at six places where the app on the phone is real: press a string, start a run, turn a plate over. It is built with [Astro](https://astro.build) and plain TypeScript, makes no request to anyone else, sets no cookie and asks Claude nothing.

You need [Bun](https://bun.sh) and Node 22.23.4 or newer. `bun install`, then:

| Command | What it does |
| --- | --- |
| `bun run dev` | Serves the page while you work on it, at http://localhost:4321. |
| `bun run check` | Checks the types. |
| `bun run test` | Checks the waitlist's function, the ask bar, the phone, Persona and what shuts the apps in. |
| `bun run test:page` | Builds the page and uses it as a visitor would, in Playwright's WebKit, silently. The first time, run `bunx playwright install webkit`. |
| `bun run build && bun run preview` | Serves the built page as Cloudflare Pages would, headers and waitlist included. |

| Path | What |
| --- | --- |
| `src/pages/index.astro` | The page and all its words. |
| `src/film/` | Plays the film's frames at whatever moment it is asked for, forwards or backwards (WebCodecs), and the list of what to play. |
| `src/stage/` | Ties scrolling to the film, lays the words on the things in it, opens the phone up close. |
| `src/phone/` | The live phone: the tab bar and chat, and the apps, each in a sandboxed frame. |
| `src/persona/` | Persona, drawn on a canvas. |
| `src/parts/` | What belongs to one place on the page: the bar you write in, the very large tab bar, the waitlist form. |
| `functions/api/waitlist.js` | Takes an email address and keeps it with the time, nothing else, in the table `waitlist.sql` makes. |
| `public/_headers` | The Content-Security-Policy, the caching, and what keeps the apps shut in. |
| `scripts/card.ts` | Takes `public/og.jpg`, the picture a link to the site shows, from the built page. |

Where a browser can't play the film, or the visitor asked for less movement or less data, the same places show as pictures with the same live phones on them. Without JavaScript it is a plain page with all the words.

## The film's files

`public/film/` holds the film cut into 15 parts, each in AV1 and H.264, wide and tall, with a still picture of its first frame. `scripts/film.ts` makes them from the frames `film/render.sh` renders, and drops the ones it replaces. It needs ffmpeg:

```sh
bun scripts/film.ts <folder with land/ and port/>
```

`bun tests/reel.check.ts <the same folder>` compares what the player shows with those frames, and measures how soon it shows it.

## Putting it online

It isn't online yet. It is made for Cloudflare Pages:

1. `wrangler d1 create elpis-waitlist`, and put the id in `wrangler.toml`.
2. `wrangler d1 execute elpis-waitlist --remote --file waitlist.sql` makes the waitlist's table.
3. `bun run build && wrangler pages deploy --branch main`. From any other branch it only makes a preview.
4. Give the project the domain in `astro.config.mjs`, and send its `pages.dev` address there with a Bulk Redirect. Turn on subpath matching, include subdomains and preserve query string, or the waitlist can still be reached there without the next step's limit.
5. Add a rate limiting rule for the path `/api/waitlist`: a few requests in 10 seconds from one address are plenty.
6. Make sure the address on the privacy page reaches someone.

`wrangler d1 execute elpis-waitlist --remote --command "SELECT * FROM waitlist ORDER BY at"` shows who has joined, and `"DELETE FROM waitlist WHERE email = lower('…')"` takes someone off it.
