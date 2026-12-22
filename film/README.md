# The film on the website

The film is drawn frame by frame with [three.js](https://threejs.org) in Playwright's WebKit, at 30 frames a second. Nothing in it is stock: the sea, the stadium, the plates, the tree, the stars and the clouds are geometry and shaders in `src/`, and what is on the phones' glass was recorded from the real app (`rec/`).

It has six stops, where the camera stands square to a phone so that the page can lay the live app on the glass, and a flight between each stop and the next. A stop is a loop of 96 frames; a flight goes at the speed the visitor scrolls.

You need [Bun](https://bun.sh), Node and ffmpeg.

```sh
bun install && bunx playwright install webkit
./render.sh land <folder>
./render.sh port <folder>
```

`land` is 2560 by 1280 and `port`, for phones held upright, 1080 by 2160: about 1,830 frames each. A render can be stopped and started again. For a quick look, `./render.sh land <folder> 1280 0.4` makes it smaller and with fewer samples a pixel.

That leaves the finished cut in `<folder>/cut`, with a `cut.json` that says where the glass, the signs and the sun are in every frame. Link the two cuts into one folder as `land` and `port` and give that to `site/scripts/film.ts`.

One frame, to try something: `bun run bundle && CUT=land node shoot.mjs still <folder> garden:0`.

| Path | What |
| --- | --- |
| `src/site.js` | The cut: the stops, the flights, where the camera stands, and the marks the page needs. |
| `src/worldA.js` to `worldH.js` | The places: the sea and the guitar, the stadium, the plates, the basil, the hall and its stars, the planet of phones, the clouds. |
| `src/engine.js`, `src/shade.js` | Light, shadow, focus, motion blur and materials. |
| `src/phone.js`, `src/persona.js` | The phone and Persona, as things with weight. |
| `src/song.json`, `src/ease.js` | The beat, which is the unit of time the moves are written in, and the curves and springs they use. |
| `cut.mjs` | Joins the end of each loop to its beginning. |
| `persona-core.js` | The shapes and springs of [persona](https://github.com/VanitasCaesar1/persona), bundled. |
| `glyphs.py` | Takes the outlines of the letters that stand in the film from the typeface. |
| `rec/`, `cards/` | Pictures of the app for the glass. |
