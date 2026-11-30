# pass1 security review

**Date:** 19 October 2026 · **Reviewer:** internal (development team) · **Scope:** the whole repository at the end of roadmap Phase 6

This is an internal review, not the independent audit planned for Phase 8. Its job is to find what can be fixed now, and to write down the risks pass1 accepts so the auditors, and anyone reading the code, can see them.

## How it was reviewed

- Read every part as an attacker would: crypto (`packages/crypto`), schemas (`packages/shared`), auth, sessions and vault routes (`apps/api`), the web client (`apps/web`), and the deployment (`Dockerfile`, `compose.yaml`, `deploy/`).
- Searched the code for dangerous patterns: HTML injection (`innerHTML`, `dangerouslySetInnerHTML`), `eval`, raw SQL, `Math.random`, `console` output, browser storage. None found outside comments.
- Probed the running API for each suspected weakness before deciding on it (caching headers, URL limits, guessing from many IPs).
- Ran the production stack (Caddy, app, Postgres) and checked headers, cookies, capabilities and logs from outside.
- `npm audit`: no known vulnerabilities in production dependencies.
- The existing tests: 154 unit and API tests, and 27 browser tests, including the heap check that a locked vault leaves no keys or passwords in memory.

## Findings, all fixed

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Medium | No limit on failed logins **per account**. Per-IP limits don't stop guessing spread over many machines: 40 guesses from 40 IPs were all checked. | After 10 failures in 15 minutes, the account refuses logins from every IP, the right password included, and the same happens for unknown emails so nothing is revealed. [`login-throttle.ts`](../apps/api/src/auth/login-throttle.ts), tested. |
| 2 | Low | API responses had no `Cache-Control`, so encrypted vaults and account data could be kept in a browser's disk cache or a cache in between. | Every `/api/` response is `Cache-Control: no-store`. Tested. |
| 3 | Low | The app and Caddy containers kept default Linux capabilities they never use. | The app runs with none, and Caddy only with the right to bind ports 80 and 443. Checked in the running stack. |
| 4 | Low | `caddy:2` and `postgres:18` were floating tags, and nothing kept any version current. | Exact image versions, plus Dependabot for npm, Docker and GitHub Actions (npm updates wait 14 days). |
| 5 | Low | Expired sessions were only deleted when the same user logged in again; inactive users' sessions stayed forever. | Deleted every hour. Tested. |
| 6 | Info | The session ID in `DELETE /api/account/sessions/:id` wasn't format-checked (Fastify's 100-character URL parameter limit already stopped abuse). | Must be exactly 64 hex characters. |

Found and fixed earlier during development, and covered by tests since:
- **The password-strength library kept the master password in memory after locking** (zxcvbn stores the last password it checked). Now wiped after every check.
- **Two simultaneous saves could both pass the plan-limit or revision check on Postgres.** Fixed with a per-user row lock.
- **The CSP was tightened until there were zero violations**, with Trusted Types, no inline scripts, and a per-page-load style nonce.

## Accepted risks and open decisions

| # | Risk | Why it's accepted for now | Plan |
|---|---|---|---|
| A | Registering with an email that's taken says so, which reveals that it has an account. | Every service without email verification has this. It's rate-limited to 5 per hour per IP. | **Fixed on 22 November 2026:** sign-up starts with the email and always answers "check your inbox". A new address gets a link to create the account; an address with an account gets an email saying so (`apps/api/src/auth/signup.ts`). |
| B | An attacker can trigger finding 1's block and stop someone logging in on a **new** device for up to 15 minutes at a time. | Logged-in devices and unlocking (which never contacts the server) keep working. Unlimited guessing is the worse risk. | **Decided on 22 November 2026: keep the block.** The sign-up puzzle (proof of work) can't replace it: a puzzle only costs computing time, so a well-equipped attacker could guess without limit. See `apps/api/src/auth/login-throttle.ts`. |
| C | Rate limits and the login block live in memory. | Correct for one server. Restarting resets them, which only helps an attacker briefly. | **Fixed on 22 November 2026:** both are counted in Postgres, shared by every API server, with IPs and emails stored only as keyed hashes. |
| D | A compromised server could send malicious JavaScript that reads vaults as they're decrypted. | A limit of every web-based password manager. The strict CSP and Trusted Types make injected script much harder, but can't stop the server itself. | Phase 8: published release hashes and reproducible builds; later the browser extension. |
| E | A malicious server can roll an item back to an older encrypted version, or hide items. | Item IDs are bound into the ciphertext, so it can't swap items, but it can choose which versions to serve. | Signed vault snapshots, if needed; documented in the README threat model. |
| F | `GET /api/vault/items` returns the whole vault in one response: up to 1 GB on the Unlimited plan. | Real vaults are a few hundred KB. Only the account's owner can request it. | **Fixed on 22 November 2026:** the vault comes in pages of 500 items, and devices fetch only what changed since their last sync (`apps/api/src/vault/sync.ts`). |
| G | Daily backups on the server's disk aren't encrypted. | Vault contents inside them are already encrypted. Emails and Argon2 hashes aren't. | [docs/deploy.md](deploy.md) explains encrypting copies before they leave the server. Consider encrypting at rest too. |
| H | Caddy compresses HTTPS responses, and compression plus secrets can leak through response sizes (BREACH). | Responses holding secrets require a `SameSite=Strict` cookie and a matching `Origin`, so another site can't make the browser fetch them and measure the size. | Revisit if any response ever reflects user input next to a secret. |
| I | `npm audit` lists 4 moderate warnings in development dependencies. | They're in an old esbuild copy inside drizzle-kit and affect only esbuild's dev server, which drizzle-kit doesn't run. Never shipped. | Dependabot updates drizzle-kit when a fixed version exists. |
| J | No error tracking (Sentry or similar). | Crashes are logged on the server. A third-party service needs strict rules on what leaves the server first. | If added: self-hosted (for example GlitchTip), and never request bodies, headers, cookies or URLs with IDs. |

## Controls checked and working

- **Crypto:**
  - Argon2id (64 MiB, 3 passes) in the browser, then HKDF to split the auth key from the encryption key.
  - AES-256-GCM with a random IV each time, the item ID as associated data, 256-byte padding, and versioned blobs.
  - A pinned test vector protects existing vaults from format changes.
  - The server rejects weak KDF settings, and the browser refuses them from the server.
- **Authentication:**
  - The server hashes auth keys again with Argon2id.
  - Unknown emails get the same responses and timing as wrong passwords, and stable fake salts.
- **Sessions:**
  - 256-bit random tokens, stored only as SHA-256.
  - The cookie is `__Host-`, `Secure`, `HttpOnly` and `SameSite=Strict`, and lasts 14 days.
  - Changing the password ends every other session.
- **Requests:**
  - Changes must come from the app's own origin.
  - Every body and parameter is checked against a schema.
  - Request size is capped, and errors never reveal internals.
- **Browser:**
  - A strict CSP with Trusted Types.
  - Keys live only in memory, and locking clears them, as the heap test checks.
  - The clipboard is cleared, links are limited to `http` and `https`, and nothing sensitive goes in browser storage.
- **Deployment:**
  - HTTPS only, with HSTS.
  - The app container runs as non-root, read-only, and with no capabilities. Postgres isn't reachable from outside.
  - Request logs contain no bodies and no IP addresses.
  - Backup and restore were tested end to end.

## Before public launch (Phase 8)

An independent security audit with a published report, a vulnerability disclosure policy and `security.txt`, email verification, a CAPTCHA on sign-up and repeated login failures, and published release hashes.

## Changes since this review

Security-relevant changes made after 19 October 2026, for the next review to check:

- **22 November 2026, sessions for apps.** Apps get a bearer token (90 days) instead of a cookie. Browsers can never get one: an app session is refused when the request has an `Origin` header, which browsers always send and can't remove. Each session only works the way it was created (cookie or token). The Origin check changed to match: a foreign `Origin` is refused as before, and a request without `Origin` is allowed only when it carries no session cookie. CSRF needs the cookie, and browsers always send `Origin` when changing data. See `apps/api/src/app.ts` and `apps/api/src/auth/sessions.ts`.
- **22 November 2026, several API servers.** Rate limits and the login block moved from memory to Postgres (`rate-limit-store.ts`, `auth/login-throttle.ts`). The IPs and emails they count are stored only as HMAC-SHA256 with a key derived from `PRELOGIN_SECRET` (`privacy-hash.ts`), so backups hold no readable IP addresses or typed emails. Migrations take an advisory lock.
- **27 November 2026, desktop app** (`apps/desktop`). Electron serves the web build from inside the app at `app://pass1`, with the web's CSP, so a compromised server can't change its code (accepted risk D doesn't apply to it). The page's API requests go through the main process, which holds the session token encrypted by the OS keychain (`safeStorage`); the page never sees it. Requests from the page are validated, including that their path stays inside the server's `/api` after URL resolution (`%2e%2e` is refused). Hardening: context isolation, sandbox, no Node.js in the page, no new windows or navigation away, only the clipboard permission, and fuses that disable `RunAsNode`, `NODE_OPTIONS` and `--inspect` and enforce ASAR integrity. Builds are unsigned for now.
- **29 November 2026, phone app (iOS).** Native crypto in a module of our own (Argon2id from the reference C code; CryptoKit for HKDF and AES-GCM), passing every conformance check on the device; keys stay in native memory and JavaScript holds only handles. The session token is in the Keychain (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). The vault locks whenever the app stops being active. Copied passwords are local-only (no Universal Clipboard) and expire by iOS's own timer.
- **29 November 2026, optional Face ID or Touch ID unlock (iOS, off by default).** Turning it on stores a copy of the vault key in the Keychain behind `.biometryCurrentSet` and `WhenPasscodeSetThisDeviceOnly`: the Secure Enclave releases it only after a biometric match, a new face or fingerprint invalidates it, and logging out deletes it. **This changes the threat model:** anyone who can unlock the phone biometrically can open pass1. The setting says so, and the README threat model lists it. See `apps/mobile/modules/pass1-crypto/ios/BiometricVault.swift`.
- **30 November 2026, encrypted offline vault on the phone (iOS).** The vault rows as the server sent them (ciphertext only), the sync position and the account's unlock details (salt, KDF settings, wrapped vault key) are kept in one file with `NSFileProtectionComplete`, in a folder left out of backups. No key or plaintext is written. The file is checked against the server's schemas when read, so a tampered file is ignored (it can't, for example, lower the KDF settings below the server's minimum), and it's only used for the account it belongs to. It's deleted on logout and when the server ends the session. Only "server unreachable" (no network, or a 5xx) falls back to it. **Accepted:** after a master password change elsewhere, the old password still opens the offline copy on a phone that hasn't synced since; the README threat model lists it. Someone who can write the file could also show an older version of an item offline, the same rollback a malicious server can already do. See `apps/mobile/src/session/vault-cache.ts` and `apps/mobile/modules/pass1-vault-cache`.
- **30 November 2026, changes made offline on the phone.** Saves, trash and restore made while the server can't be reached wait in the same protected file, already encrypted, and are sent in order later (`apps/mobile/src/session/vault-sync.ts`). They go through the same API and revision checks as any edit, so the server's view of security is unchanged. A conflicting edit is never forced: it's created as a new item. Before a queued save is sent, the phone checks that it decrypts with the vault key; anything else is dropped, so someone who can write the file can't make the phone overwrite a real item on the server with garbage. Logging out with changes waiting asks first, because it deletes them.
- **30 November 2026, the browser extension (`apps/extension`).** No host access until the person chooses a server, then that origin only (`optional_host_permissions`); filling via `activeTab` and `scripting`, so only the clicked tab, top frame only. Extension pages have a strict CSP (`script-src 'self' 'wasm-unsafe-eval'`, no inline code). The session token and account details are in `chrome.storage.local`, like the web's cookie on disk; the vault key's raw bytes are in `chrome.storage.session` (memory only, not readable by content scripts) and dropped after 15 minutes without use, on screen lock and on browser exit. `unwrapVaultKeyBytes` in `@pass1/crypto` exists only for this. Fill refuses non-https pages (except localhost) and pages whose host doesn't match the login, and the injected function checks the page's origin again before writing, so a navigation after the check fills nothing. Copied passwords aren't cleared from the clipboard yet (TODO in `VaultScreen.tsx`).
- **30 November 2026, the browser extension's requests.** Requests with an extension Origin (`chrome-extension://`, `moz-extension://`, `safari-web-extension://`, `packages/shared/src/browser-extension.ts`) are treated like an app's: they may start a token session and are refused when they carry the web's session cookie. A web page can't send such an Origin, and the cookie rule keeps CSRF protection whole. An extension that can already reach the pass1 site could take over the web app anyway, so this adds no new access.
- **30 November 2026, AutoFill extension (iOS).** The offline vault file moved into the App Group `group.app.pass1.mobile`, so the extension (`apps/mobile/autofill`) can read it; same file protection, still out of backups. The extension asks for the master password, derives keys with the same Argon2id settings, and keeps decrypted logins only in its own memory until it closes. Argon2 settings outside pass1's bounds are refused, so a tampered file can't ask for huge memory. Websites match by host or subdomain (`www.` ignored), and filling always takes a tap on a named login; nothing is given to iOS's credential identity store. To check: whether 64 MiB Argon2id fits the extension's memory on a real iPhone, and the subdomain rule for shared hosting domains (an item saved for `github.io` is suggested on every `*.github.io` site).
