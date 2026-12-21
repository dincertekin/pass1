This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

This app is the `@pass1/mobile` workspace of an npm-workspaces monorepo. Use npm, not bun, yarn or pnpm. Run `npx expo …` commands from `apps/mobile`, and the npm scripts from the repository root:

```bash
npx expo install <package>          # ALWAYS use instead of npm install: resolves SDK-compatible versions
npx expo install --fix              # fix incompatible package versions
npx expo-doctor                     # diagnose dependency and config issues
npm run ios -w @pass1/mobile        # build and run in the iOS Simulator (needs Xcode and CocoaPods)
npm run typecheck -w @pass1/mobile  # typecheck
npm test -w @pass1/mobile           # vitest
(cd apps/mobile/autofill && swift test)   # the AutoFill extension's Swift vault reader
```

There's no linter. Run typecheck and tests before declaring any task done, and the root `npm run typecheck` and `npm test` when you change a shared package.

## Screens and navigation

There is no navigation library, and no Expo Router. Don't add one without being asked. `src/App.tsx` decides which screen shows from the session state (starting, logged out, locked, unlocked) and, once unlocked, from which item, editor or settings panel is open. Screens live in `src/screens/` and receive data and callbacks as props. This is deliberate: locking or logging out swaps the whole tree, so no screen holding decrypted data stays mounted.

Shared logic (API client, sync, health, item forms, generator settings, UI text, design tokens) comes from `@pass1/core`, `@pass1/crypto` and `@pass1/shared`. Put new logic there when the web app or the extension could use it, not in `src/`.

## Builds

Builds are local, with `expo run:ios` (`npm run ios -w @pass1/mobile`). There's no EAS setup (`eas.json`) and no over-the-air updates. Don't add either without being asked. OTA updates would change the code that handles the vault without a store review, which matters for a password manager.

## Rules

- `ios/` and `android/` are generated (Continuous Native Generation) and gitignored. Never create or edit them by hand. Configure native behavior in `app.json` and config plugins: `plugins/with-autofill-extension.js` adds the iOS AutoFill target from `autofill/Extension/`.
- The app uses its own native modules in `modules/` (`pass1-crypto`, `pass1-clipboard`, `pass1-vault-cache`), so it never runs in Expo Go. It always needs a development build (`npm run ios -w @pass1/mobile`).
- `pass1-crypto` is the app's crypto provider. It must keep passing every check in `@pass1/crypto`'s `conformance.ts`, which the app runs on the device before opening a vault.
- The Swift vault reader in `autofill/` reads the file the app writes. When the vault format or the login-matching rule (`isLoginForPage` in `@pass1/core`) changes, update the Swift side, then regenerate its fixture with `npx tsx apps/mobile/autofill/make-fixture.mts` from the repository root.
- The repository root's AGENTS.md has the security rules that apply here too.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
