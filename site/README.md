# The website

One page with one phone on it. Ask for something and the phone turns round as that app, and the page changes with it. The app on the glass is the real one: press a string, start a run, turn a plate over. It is built with [Astro](https://astro.build), [three.js](https://threejs.org) and plain TypeScript, makes no request to anyone else, sets no cookie and asks Claude nothing.

You need [Bun](https://bun.sh) and Node 22.23.4 or newer. `bun install`, then:

| Command | What it does |
| --- | --- |
| `bun run dev` | Serves the page while you work on it, at http://localhost:4321. |
| `bun run check` | Checks the types. |
| `bun run test` | Checks the waitlist's function, the ask bar, the phone, Persona and what shuts the apps in. |
| `bun run test:page` | Builds the page and uses it as a visitor would, in Playwright's WebKit, silently. The first time, run `bunx playwright install webkit`. |
| `bun run shots` | Takes the pictures the phone wears while it turns, `public/screens/`. |
| `bun run build && bun run preview` | Serves the built page as Cloudflare would, headers and waitlist included. |

| Path | What |
| --- | --- |
| `src/pages/index.astro` | The page and all its words. |
| `src/live/` | The phone and what flies round it, drawn with three.js; the colours, picture and app of each world; and what turns one world into the next as you scroll or ask. |
| `src/toys/` | What there is to play with beside the phone: the strings, the runs, the plates, the basil, the stars. |
| `src/phone/` | The live phone: the tab bar and chat, and the apps, each in a sandboxed frame. |
| `src/persona/` | Persona, drawn on a canvas. |
| `src/parts/` | What belongs to one place on the page: the bar you write in, the very large tab bar, the waitlist form. |
| `functions/api/waitlist.js` | Takes an email address and keeps it with the time, nothing else. |
| `functions/index.js` | What Cloudflare runs: the files, the waitlist and the small database it is kept in. |
| `public/_headers` | The Content-Security-Policy, the caching, and what keeps the apps shut in. |
| `scripts/shots.ts` | Takes `public/screens/`, the pictures the phone wears while it turns, from the live phone itself. Run it after a change to an app or to the phone. |
| `scripts/card.ts` | Takes `public/og.jpg`, the picture a link to the site shows, from the built page. |

Where a browser has no WebGL, the phone is a flat one with the same live apps on it. Where the visitor asked for less movement, nothing flies or turns. Without JavaScript it is a plain page with all the words.

## Putting it online

It is at [elpis.vestapowered.in](https://elpis.vestapowered.in), run by Cloudflare as a Worker with the built files beside it. `wrangler.jsonc` holds the domain, the waitlist and its limit of ten joins a minute from one address. Signed in to the Cloudflare account that has the domain, this builds the site and puts it online:

```sh
bun run deploy
```

If that isn't wrangler's usual login, add `--profile` and the login's name. To put the site somewhere else, change the address in `wrangler.jsonc`, `astro.config.mjs`, `public/` and `scripts/serve.ts`.

To see who has joined, open Durable Objects in Cloudflare's dashboard, then `elpis-site_Waitlist`, then Data Studio, and give it the name `everyone`. There, `SELECT * FROM waitlist ORDER BY at` shows them all and `DELETE FROM waitlist WHERE email = lower('…')` takes someone off.
