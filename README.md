<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <img alt="pass1: passwords only you can read. Encrypted in your browser before they're sent; the server only stores ciphertext it can't open." src="docs/assets/banner-light.svg" width="100%">
</picture>

<p align="center">
  <a href="https://github.com/dincertekin/pass1/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/dincertekin/pass1/ci.yml?label=tests" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-111827" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/built%20with-TypeScript-111827?logo=typescript" alt="Built with TypeScript">
</p>

<p align="center">
  <b>Passwords only you can read.</b><br>
  A zero-knowledge, open-source password manager that runs in your browser.
</p>

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#threat-model">Threat model</a> ·
  <a href="#questions">Questions</a> ·
  <a href="docs/deploy.md">Self-hosting</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#would-you-like-to-support-pass1">Support</a>
</p>

---

pass1 is a **zero-knowledge password manager** for the web. Your vault is encrypted in the browser before it is sent anywhere, so the server only ever stores ciphertext it cannot read.

- **Private:** encrypted on your device, with site names and URLs encrypted too. The server can't read your vault.
- **Simple:** a clean vault with search, favorites, a password generator and password health checks.
- **Careful:** standard cryptography only (Argon2id, AES-256-GCM), a strict Content Security Policy, and a published security review.
- **Yours:** open source, and you can host it on your own server.

> 🚧 Work in progress. See the [roadmap](#roadmap).

![The pass1 vault: a list of logins with password health badges, and one item open](docs/assets/screenshot-vault.png)

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshot-register.png" alt="Creating a vault from the sign-up link: the email filled in from the link, a master password strength meter and a warning that there is no password reset"></td>
    <td>Creating a vault, from the link in the sign-up email. There is no password reset, because the server never sees the master password.<br><br><sub>Screenshots use demo data.</sub></td>
  </tr>
</table>

## How it works

```
master password ──Argon2id(salt)──► master key (never leaves the browser)
                                       │
                        HKDF ┌─────────┴─────────┐
                             ▼                   ▼
                      encryption key          auth key ──► sent to server,
                             │                              stored as Argon2id(auth key)
                             ▼
              unwraps a random VAULT KEY (stored encrypted on the server)
                             │
                             ▼
       each item: AES-256-GCM(vault key, random IV, AAD = item ID, padded JSON{name, url, username, password, notes})
```

- **The server never sees the master password or any plaintext.** It receives an auth key derived through HKDF, which can't be used to recover the encryption key.
- **A random vault key, wrapped by the master key.** Changing the master password re-wraps one key instead of re-encrypting every item.
- **Whole-item encryption.** Site names and URLs are encrypted too.
- **Padding.** Each item is padded to a multiple of 256 bytes, so the size of the ciphertext doesn't reveal how long a password is.
- **Bound to its ID.** The item ID is authenticated with the ciphertext (AES-GCM associated data), so a server that swaps two items' ciphertexts causes decryption to fail instead of showing the wrong password.
- **Versioned.** Every stored blob carries a format version, and a pinned test vector makes sure existing vaults keep decrypting.
- **Standard primitives only:** Argon2id (via `hash-wasm`), HKDF-SHA256 and AES-256-GCM (via the Web Crypto API).

The latest security review, with every finding and accepted risk: [docs/security-review.md](docs/security-review.md).

## Threat model

| Protects against | Does not protect against |
|---|---|
| Database leak or server breach | Malware or a keylogger on the user's device |
| A malicious server operator reading vaults | A compromised server serving malicious JavaScript (a limit of every web-based password manager; the desktop app ships its own code and isn't affected) |
| Traffic interception | Weak master passwords (Argon2id slows guessing but can't prevent it) |
| Guessing a master password through the login form, from one machine or many | A malicious server rolling an item back to an older version, or hiding an item |
| Creating accounts in bulk cheaply: each sign-up costs about a second of computing | Someone who can unlock your phone with their face or finger, if you turned on Face ID or Touch ID for pass1 (off by default) |
| Finding out which emails have accounts: sign-up always says "check your inbox", and the email tells the owner what happened | Your old master password opening the offline copy on a phone that hasn't been online since you changed it |

**What the server can see:** your email, and for an hour, any email address someone asked to sign up with; how many items you have and their sizes (padded to 256 bytes); when each was created, changed, moved to the trash or deleted (the IDs of deleted items are kept, so your other devices can remove them too); and, for each logged-in device, the browser name (or the name an app gives its device) and when it was last used. It never sees item names, websites, usernames, passwords or notes, and it doesn't log IP addresses.

**There is no account recovery.** If the master password is lost, the vault cannot be decrypted. That is the point of zero knowledge.

## Questions

**Can the pass1 server read my passwords?**
No. Your vault is encrypted in your browser with a key derived from your master password, which never leaves your device. The server stores only ciphertext (item names and websites included) and can't decrypt it. See [How it works](#how-it-works) and the [threat model](#threat-model).

**What happens if I forget my master password?**
Your vault can't be recovered, by anyone. There is no reset, because the server never knows your master password. Choose a long passphrase you'll remember, and keep a copy somewhere safe.

**Is pass1 safe to use today?**
It's a work in progress. The whole app has had a security review, with every finding fixed or written down in [docs/security-review.md](docs/security-review.md), but it hasn't had an independent audit yet. That's on the [roadmap](#roadmap).

**Can I host it myself?**
Yes. It runs on one Linux server with Docker Compose: HTTPS, the app, Postgres and daily backups. See [Deploying pass1](docs/deploy.md).

**Can I import my passwords from another password manager?**
Yes: from Chrome, Edge, Safari, Bitwarden and 1Password, and from pass1's own encrypted export.

**Does it work on my phone?**
Yes, in your phone's browser: the vault rearranges itself for small screens. An iPhone app with AutoFill and a browser extension for Chrome are being built; see the [roadmap](docs/cross-platform-roadmap.md).

**Is it free?**
The code is open source under the MIT license, and hosting it yourself costs nothing. A hosted service with free and paid [plans](docs/plans.md) is being prepared; the paid features aren't built yet.

**How is it different from Bitwarden or 1Password?**
At its core it works the same way: your vault is encrypted on your device. pass1 aims to be small and easy to review: one web app, standard cryptography only, a strict Content Security Policy, and a written threat model that says plainly what it doesn't protect against.

## Project structure

```
packages/crypto   Key derivation, vault key wrapping, item encryption, on any platform's crypto
                  provider that passes the conformance checks (src/conformance.ts)
packages/shared   zod schemas for API requests and responses, plan limits
packages/core     What every app shares, without browser or React: API client, sync, search,
                  password health, importers
apps/api          Fastify + TypeScript REST API, Drizzle ORM on Postgres (PGlite in development)
apps/web          React + TypeScript + Vite client
apps/desktop      Electron desktop app: the web build served from inside the app, hardened
apps/mobile       Expo (React Native) phone app; its native modules: pass1-crypto (crypto and
                  Face ID), pass1-clipboard (copying), pass1-vault-cache (the offline vault);
                  autofill/ is the iOS AutoFill extension in Swift, added by plugins/
apps/extension    Browser extension (Chrome, Manifest V3): log in, unlock, fill and copy
apps/e2e          Playwright end-to-end tests against the production build, web and desktop
```

## Getting started

Requires Node.js 22+.

```bash
npm install
npm test            # run all tests
npm run dev:api     # API on http://localhost:3000 (database in apps/api/data/pglite, no setup needed)
npm run dev:web     # web app on http://localhost:5173
npm run dev:desktop # the desktop app, against the API on localhost:3000 (start dev:api first)
npm run ios -w @pass1/mobile  # the phone app in the iOS Simulator (needs Xcode and CocoaPods), against
                              # the API on localhost:3000; EXPO_PUBLIC_PASS1_SERVER_URL sets another server
(cd apps/mobile/autofill && swift test)  # the AutoFill extension's vault reader, on this Mac
npm run build -w @pass1/extension  # then chrome://extensions → Developer mode → Load unpacked → apps/extension/dist
npm run mail:dev    # once: starts Mailpit in Docker, which catches sign-up emails (http://localhost:8025)
npm run test:e2e    # builds, then runs the browser tests (uses your installed Google Chrome)
```

Deploying to a server: [docs/deploy.md](docs/deploy.md).

## Roadmap

The app itself is built: vault, crypto, import and export, sessions, a strict CSP, end-to-end tests, Docker deployment and a security review. The full list is in [What's built](docs/progress.md). Next:

- [ ] One real checkout through Paddle's sandbox ([docs/deploy.md](docs/deploy.md#billing-with-paddle))
- [ ] Paid features: TOTP codes, breach report (HIBP k-anonymity), file attachments, emergency access
- [ ] Error tracking (Sentry or similar, with nothing sensitive in reports)
- [ ] Landing page that explains the security model in plain words
- [ ] Terms of service and privacy policy
- [ ] `security.txt`, a vulnerability disclosure policy, a status page
- [ ] Reproducible builds, with a published hash of every release
- [ ] TOTP 2FA and passkeys for logging in
- [x] Browser extension for Chrome, first version (filling, copying); Firefox and Safari next
- [ ] Independent security audit, with the report published

## Contributing

Issues and pull requests are welcome. Start with [Getting started](#getting-started); `npm test` runs everything. Please report security issues privately, as described in [SECURITY.md](SECURITY.md), not in a public issue.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): what changed, in plain words`, for example `feat(vault): sync only what changed` or `fix(api): refuse an expired session`. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`. Scopes are the package or app: `crypto`, `shared`, `core`, `api`, `web`, `desktop`, `mobile`, `extension`, `e2e`, `deploy`, or an area such as `vault` or `billing`. Mark security fixes with `fix(security):` once they're public.

## Would you like to support pass1?

pass1 is open source, and it stays open source. If you find it useful, you can:

- **[Buy me a coffee](https://buymeacoffee.com/dincertekin)**: it keeps the work going.
- **Give it a star** on GitHub, so more people find it.
- **Tell a friend** who still reuses passwords.

Thank you!

## License

[MIT](./LICENSE) © Dinçer Tekin
