<p align="center">
  <img src="site/public/og.jpg" width="720" alt="The top of Elpis's site: the headline 'I turn into the app you need.' beside Persona, a glowing face, and a yellow iPhone that asks 'What do you keep meaning to do?'" />
</p>

<h1 align="center">Elpis</h1>

<p align="center">
  An iPhone app that builds the apps you ask for.
</p>

When you first open Elpis, it's empty. You tell Persona, the face in the corner of the tab bar, what you need, such as learning guitar, running a 5K or keeping your basil alive. Elpis then builds you an app for it, with its own screens, tabs and look. You can ask for changes at any time.

- **You can watch it being built.** Elpis asks you up to two questions, then builds two or three screens. The first version takes about a minute and a half.
- **You change an app by asking.** Tell Persona what's missing and Elpis redraws the screen, keeping what you've already put in it. You can undo the last eight changes to each app.
- **It notices your habits.** If you do the same thing three times in a row, Elpis offers to make a button for it. If you keep opening one screen more than the ones before it, it offers to move that screen to the front.
- **You can have as many apps as you like.** They all live inside Elpis, and you can switch between them.
- **Your data is stored on your iPhone.** Elpis has no accounts and no server of its own. It uses Claude, an AI model made by Anthropic, to plan and build the screens. When you ask for something, your message and everything in the app you're using are sent to Claude. The [privacy page](https://elpis.vestapowered.in/privacy) lists everything that is sent.
- **The apps are sandboxed.** They can't use the internet, the camera or the microphone, and they can't access your other apps.

You need an iPhone with iOS 18.4 or newer. Elpis isn't in the App Store yet, and there's no Android version yet. You can try four example apps on [the website](https://elpis.vestapowered.in).

## Run it

You need a Mac with Xcode 27, [Bun](https://bun.sh), an Apple developer team and an Anthropic API key. These commands install the packages, generate the native bindings and start the dev server. Press `i` in the dev server to open Elpis in a simulator.

```sh
bun install
bun run start
```

To install Elpis on an iPhone, first open `ios/NitroUI.xcodeproj` and set your own team and bundle identifier on the **NitroUI** target. Then run this command, which installs a version that works without the dev server. Replace `<UDID>` with your iPhone's identifier, which Xcode shows under Window > Devices and Simulators.

```sh
bun run ios --device <UDID> --release
```

Your Anthropic API key is never included in a build. The first command below saves it in your Mac's Keychain, and you only need to run it once. It asks for the key and doesn't show it as you type. The second command sends the key to a phone or simulator that already has Elpis on it, which stores it in its own Keychain. Run it once for each device.

```sh
security add-generic-password -a "$USER" -s elpis-anthropic-key -w
./give-key.sh <UDID>
```

Elpis limits how much it spends on Claude. It tells you once when the total reaches $20, and it stops sending requests before the total goes over $50. There is no monthly reset, and each phone keeps its own total. The total starts at $5 instead of zero, to include what was spent while Elpis was being made. You can change all three numbers in `src/claude/purse.ts`.

## Project structure

| Path | What's in it |
| --- | --- |
| `src/brain/` | Everything Elpis remembers: your apps, your messages, the undo history and what you did. It also decides when to suggest a change. |
| `src/claude/` | The prompts, the requests to Claude and the spending limit. |
| `src/stage/`, `src/ui/` | The interface, built with [NitroUI](https://github.com/margelo/nitro-ui): the tab bar, the chat, the app cards and the animation you see while an app is being built. |
| `Modules/Face` | Persona, drawn as a native view. |
| `Modules/Kit` | Text fields, icons, haptics, Keychain access and other native code. |
| `Modules/Page` | The web view that the built screens run in, and the rules that sandbox it. |
| `site/` | The website, which has its own [README](site/README.md). |
| `ios/`, `android/` | The native projects. The Android one is still the unchanged NitroUI template. |

## Tests

| Command | What it tests |
| --- | --- |
| `bun run typecheck` | The TypeScript types. |
| `bun run test` | What Elpis remembers, the requests to Claude, the spending limit and the rules for built screens. It never calls Claude. |
| `Modules/Page/tests/run.sh` | The sandbox. The test runs on macOS and tries to break out of the web view. |
| `bun Modules/Page/tests/check.mjs` | Whether the saved example screens still work in WebKit. The first time, run `bun install` and `bunx playwright install webkit` in `site/`. |
| `./bench.sh <UDID>` | How smoothly Elpis runs on a phone. It installs a separate copy of the app, so your own isn't touched. |

## Thanks

Persona comes from the [persona](https://github.com/VanitasCaesar1/persona) project, and the tab bar is based on [tabcn](https://github.com/VanitasCaesar1/tabcn). `ios/` and `android/` started from the NitroUI template ([MIT](licences/NitroUI.txt)). The fonts are [Archivo](https://github.com/Omnibus-Type/Archivo) and [IBM Plex Mono](https://github.com/IBM/plex).

## Licence

[MIT](LICENSE) © 2026 Chakravarthi Chintapatla. The two fonts are under the SIL Open Font License, and their licences are in `site/public/fonts/`.
