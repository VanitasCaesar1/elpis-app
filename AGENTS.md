# Elpis: notes for agents

An iPhone app that starts empty and turns into the app its owner asks for. [`README.md`](README.md) says what is where.

## Rules of this project

- **Sonnet, never Opus.** Claude Sonnet plans and draws the screens (`src/claude/claude.ts`). The owner doesn't want Opus in the app.
- **Money.** Elpis may spend $50 on Claude in all, for the whole app and not for each one it makes (`src/claude/purse.ts`). Tests, the bench and the website ask Claude nothing: they play back `tests/recordings.json`. Don't run anything that does ask it unless you are told to.
- **The key** is never in a build, a file, a log or git. `give-key.sh` hands it to one phone, which keeps it in its Keychain.
- **Shut in.** Claude's code runs only inside `Modules/Page`. After any change there, run `Modules/Page/tests/run.sh`; nothing it lists may get out.
- **Phones.** The team and the bundle identifier in `ios/NitroUI.xcodeproj` are the owner's choice: leave them. Don't build for a phone or install on one unless you are asked.
- **Quiet.** Never play its sounds aloud while testing.
- **Words.** Persona speaks as "I". The site's questions and its privacy page say "we". Short, plain, no caveats in a headline.
- **Generated.** `Modules/Page/src/*.generated.ts` are written by `bun Modules/Page/scripts/embed.ts`: run it after a change to `runtime.page.js` or to the fonts in `site/public/fonts`. `site/public/live/` and `site/src/phone/apps.json` are made by `site/scripts/screens.ts` and aren't in git. `Modules/*/nitrogen/` and `.nitro/` come from `bun run nitro-ui prepare`.

Before you call something done: `bun run typecheck` and `bun run test` here, and in `site/` `bun run check`, `bun run test` and `bun run test:page` (Playwright's WebKit; never Chrome). In commands meant to be pasted, no `#` comments: zsh takes them for arguments.

## NitroUI

Before working on this app, run `bun run nitro-ui upgrade --json` to check whether an SDK upgrade needs native project changes. When migrations are pending, read the skill and guides returned by that command. Apply them within the user's requested scope, or report the pending work. Do not mark migrations complete until their native changes have been validated.

Use the [nitro-ui skill](.agents/skills/nitro-ui/SKILL.md) to find and read the SDK guides and package documentation relevant to the task.

Use [nitro-ui-migrate-react-native](.agents/skills/nitro-ui-migrate-react-native/SKILL.md) when porting an existing React Native or Expo app from source.

Use [nitro-ui-performance](.agents/skills/nitro-ui-performance/SKILL.md) when adding remote images, reviewing a feature for performance, or profiling the app.

`ios/` and `android/` are permanent, user-owned native projects. Native app settings and delegate customizations belong in those projects. Local Nitro modules live in `Modules/`, with their specs, Swift and Kotlin implementations, and native build manifests. `.nitro/` contains disposable build metadata and links to those sources. Run `bun run nitro-ui prepare` after changing module configuration or specs; do not edit generated files in `.nitro/`.

When NitroUI seems to be missing a feature, prop, or API, start with [nitro-ui-missing-api](.agents/skills/nitro-ui-missing-api/SKILL.md). For app-specific native functionality, use [nitro-ui-native-code](.agents/skills/nitro-ui-native-code/SKILL.md) to create or extend an app-local module or native view. The CLI scaffolds modules with `bun run nitro-ui module FeatureName`.
