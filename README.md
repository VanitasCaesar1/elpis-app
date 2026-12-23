<p align="center">
  <img src="site/public/og.jpg" width="720" alt="The top of Elpis's site: the headline 'I turn into the app you need.' beside Persona, a glowing face coming up out of the sea at dusk" />
</p>

<h1 align="center">Elpis</h1>

<p align="center">
  An iPhone app that starts empty and turns into the app you ask for.
</p>

You tell Persona, the face in the corner of the tab bar, what you need: to learn guitar, to run a 5K, to keep the basil alive. Elpis becomes that app, with its own screens, look and tabs. Ask again and it changes.

- **Made while you watch.** Up to two questions, then two or three screens. A first app takes about a minute and a half.
- **Changed by asking.** Say what's missing and the screen is drawn again around what you already put in it. Undo takes back the last eight changes.
- **It notices.** Do the same thing three times in a row and it offers you one button for it. Open one screen the most and it offers to put that first.
- **As many apps as you like.** They live side by side, and you pick one from their cards.
- **Kept on the phone.** There is no Elpis account and no Elpis server. Claude, made by Anthropic, plans and draws the screens; [what it is sent](site/src/pages/privacy.astro) is written out on the site.
- **Shut in.** A made screen can't reach the internet, the camera, the microphone or your other apps.

Elpis runs on iPhones with iOS 18.4 or newer. It isn't in the App Store yet, and Android isn't ready.

## Run it

You need a Mac with Xcode 27, [Bun](https://bun.sh), an Apple developer team and an Anthropic API key. Installing also makes the native bindings. The dev server opens Elpis in a simulator when you press `i` in it.

```sh
bun install
bun run start
```

On an iPhone, without the dev server:

```sh
bun run ios --device <UDID> --release
```

To sign it yourself, choose your team and a bundle identifier of your own for the **NitroUI** target in `ios/NitroUI.xcodeproj`.

The key is never part of a build. Put it in your Mac's Keychain once (the first command asks for it and doesn't show it), then hand it to each phone, which keeps it in its own Keychain:

```sh
security add-generic-password -a "$USER" -s elpis-anthropic-key -w
./give-key.sh <UDID>
```

Elpis stops asking Claude after $50 in all and says so once at $20. The count starts at $5, already spent while Elpis was being made. The numbers are in `src/claude/purse.ts`.

## What is where

| Path | What |
| --- | --- |
| `src/brain/` | What Elpis knows: the apps, the talk, undo, what you did, and when to offer a change. |
| `src/claude/` | The prompts, the requests to Claude, and the purse that counts what they cost. |
| `src/stage/`, `src/ui/` | Everything on screen, drawn with [NitroUI](https://github.com/margelo/nitro-ui): the dock, the chat, the cards, the making. |
| `Modules/Face` | Persona, as a native view. |
| `Modules/Kit` | Fields, icons, haptics, the Keychain and other native parts. |
| `Modules/Page` | The web view a made screen runs in, and the rules that shut it in. |
| `site/` | The website, with its own [notes](site/README.md). |
| `film/` | The film the website plays, with its own [notes](film/README.md). |
| `ios/`, `android/` | The native projects. Android is still NitroUI's template. |

## Check it

| Command | What it checks |
| --- | --- |
| `bun run typecheck` | Types. |
| `bun run test` | The brain, the requests to Claude, the purse and the rules for made screens. It asks Claude nothing. |
| `Modules/Page/tests/run.sh` | Attacks the web view made screens run in, on macOS. |
| `bun Modules/Page/tests/check.mjs` | Every recorded screen, in WebKit. Install `site/` first. |
| `./bench.sh <UDID>` | How smoothly it runs on a phone, as an app of its own beside the real one. |

## Thanks

Persona comes from [persona](https://github.com/VanitasCaesar1/persona), and the tab bar grew out of [tabcn](https://github.com/VanitasCaesar1/tabcn). `ios/` and `android/` began as NitroUI's template ([MIT](licences/NitroUI.txt)). The type is [Archivo](https://github.com/Omnibus-Type/Archivo) and [IBM Plex Mono](https://github.com/IBM/plex), both under the SIL Open Font License; their licences are in `site/public/fonts/`.

## Licence

[MIT](LICENSE) © 2026 Chakravarthi Chintapatla. The two typefaces keep their own licence, the SIL Open Font License.
