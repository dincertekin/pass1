# pass1

A zero-knowledge password manager. Vaults are encrypted on the device before they're sent; the server only stores ciphertext it can't read. TypeScript monorepo (npm workspaces), Node 22+. The README explains the crypto design and the threat model; read them before changing anything that touches keys, items or what the server stores.

## Layout

```
packages/crypto   Key derivation, vault key wrapping, item encryption, on a CryptoProvider
packages/shared   zod schemas for every API request and response, plan limits, CSP, app versions
packages/core     Shared by every app: API client, sync, search, health, importers, i18n, design tokens
apps/api          Fastify API, Drizzle ORM on Postgres (PGlite in development and tests)
apps/web          React + Vite + Tailwind web app
apps/desktop      Electron app serving the web build from inside the app
apps/mobile       Expo (React Native) iPhone app, native modules in modules/, iOS AutoFill in autofill/ (Swift)
apps/extension    Chrome extension (Manifest V3)
apps/checkout     Static Paddle checkout page, served from its own origin
apps/e2e          Playwright tests against the production build (web, desktop, extension, phone layout)
deploy/, Dockerfile, compose.yaml   Self-hosting: Caddy, the app, Postgres, backups
docs/             Deploy guide, security review, roadmap, what's built
```

`apps/mobile` has its own [AGENTS.md](apps/mobile/AGENTS.md) for Expo specifics.

## Commands

```bash
npm install
npm run typecheck              # every workspace
npm test                       # every workspace's vitest suite
npm run build
npm test -w @pass1/api         # one workspace
npm test -w @pass1/api -- src/vault/vault.test.ts   # one file
npm run dev:api                # API on :3000, database in apps/api/data/pglite
npm run dev:web                # web on :5173
npm run test:e2e               # builds, then Playwright (needs Chrome locally and Mailpit: npm run mail:dev)
npm run db:generate -w @pass1/api   # new migration from src/db/schema.ts
npm run tokens                 # regenerate apps/web/src/styles/tokens.css
(cd apps/mobile/autofill && swift test)   # Swift vault reader, macOS only
```

Before calling a change done, run `npm run typecheck` and `npm test`. CI also runs the API tests on real Postgres 18 (`TEST_DATABASE_URL=postgres://…`), the e2e suite and a Docker build. There's no linter or formatter; match the surrounding code.

## Security rules

These are the product. A change that breaks one is wrong even if the tests pass.

- **The server never sees plaintext or the master password.** Item names, URLs, usernames, passwords and notes are encrypted client-side. Don't add fields that leak them, and don't log request bodies, keys, tokens, emails or IPs. The server stores IPs and emails for rate limits only as keyed hashes (`apps/api/src/privacy-hash.ts`).
- **Crypto stays in `packages/crypto` and uses only Argon2id, HKDF-SHA256 and AES-256-GCM** through a `CryptoProvider`. A new provider must pass `src/conformance.ts`. Use the provider's randomness, never `Math.random`.
- **Never change the pinned test vectors** in `packages/crypto/src/crypto.test.ts`. If the stored format must change, add a new format version and keep the old one decrypting.
- **Keys live in memory only**, and locking drops them. The e2e heap test checks that a locked vault holds no keys or passwords. Don't put keys or decrypted items in localStorage, IndexedDB or other persistent storage (the extension's `chrome.storage.session` is in-memory by design).
- **Strict CSP with Trusted Types**: no inline scripts, no `eval`, no `innerHTML` or `dangerouslySetInnerHTML`, styles only through the nonce. Every e2e test fails on a CSP violation or uncaught page error. The policy lives in `packages/shared/src/content-security-policy.ts`.
- **Third-party scripts never run where vaults are decrypted.** Paddle loads only on `apps/checkout`.
- **Never reveal whether an email has an account**: sign-up always answers "check your inbox", and prelogin returns fake salts for unknown emails.
- **The API must work with several servers running**: shared state (rate limits, throttles, used challenges) goes in Postgres, not in memory.
- When a change affects what the server can see, a threat or an accepted risk, update `docs/security-review.md`, and the README threat model if it applies.

## Code rules

- **`@pass1/core` runs everywhere**: no `window`, `document`, `localStorage`, `navigator`, `process`, `Buffer` or `node:` imports. `platform-free.test.ts` enforces this. Platform-specific code goes in the app and is passed in.
- **Put shared logic in `packages/`, not in an app.** When two apps need the same rule, move it to `core` or `shared` (recent `refactor(core): share …` commits do this). The Swift AutoFill code mirrors some of it: `isLoginForPage` in `core/src/site-match.ts` and the vault file format. Change both together, and regenerate the Swift fixture with `npx tsx apps/mobile/autofill/make-fixture.mts` when the format changes.
- **API contracts are zod schemas in `packages/shared`**, used by the API and the clients. Change the schema first.
- **Database**: edit `apps/api/src/db/schema.ts`, then `npm run db:generate -w @pass1/api`. Never edit a migration that has already been committed. API tests use `createTestApp` from `src/test-helpers.ts`. A new table must be added to the truncate list in `emptyTestDatabase`.
- **All UI text goes in `packages/core/src/i18n/en.ts`** as `"screen.what"` keys. Short, plain, active voice, with no exclamation marks and no em dashes. The i18n test fails on unused keys or placeholders that don't match.
- **Design tokens live in `packages/core/src/design-tokens.ts`.** `tokens.css` is generated, so don't edit it; run `npm run tokens`.
- **Icons come from the Lucide icon pack** (`lucide-react` in the web app). Never draw an icon yourself: no hand-written `<svg>`, path data or icon images, and no second icon pack. The phone app and the extension don't use Lucide yet. The phone shows ★ and ☆ as text, and the extension has no icons. Ask before adding Lucide there: on the phone, `lucide-react-native` needs `react-native-svg`, a native dependency. App icons are designed files (`design/app-icon/`, `apps/desktop/icons/`, `apps/extension/public/icons/`); don't redraw them. The desktop's icon files are made from `pass1.svg` with `npm run icons -w @pass1/desktop`.
- **Old apps**: when the API drops support for an old client, raise `MIN_SUPPORTED_APP_VERSION` in `packages/shared/src/app-versions.ts` (the server answers 426).
- TypeScript is strict with `noUncheckedIndexedAccess` and `verbatimModuleSyntax` (use `import type`). Only add a dependency when you need it; Dependabot holds npm updates for 14 days.
- Comments explain *why* in full sentences, as in the existing code. Tests describe behaviour in plain words.

## Commits and docs

Conventional Commits: `type(scope): what changed, in plain words`, e.g. `feat(vault): sync only what changed`. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`. Scopes: `crypto`, `shared`, `core`, `api`, `web`, `desktop`, `mobile`, `extension`, `e2e`, `deploy`, or an area like `vault` or `billing`. The body says what changed for the user and why, in short plain paragraphs. One logical change per commit; split shared-code refactors from the feature that uses them.

When a feature lands, update the README (structure, getting started, roadmap) and `docs/progress.md` or `docs/cross-platform-roadmap.md` as needed. Report security issues privately (see SECURITY.md), never in a public issue or commit message before the fix is public.
