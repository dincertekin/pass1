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
  A zero-knowledge, open-source password manager that runs in your browser.
</p>

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#threat-model">Threat model</a> ·
  <a href="#questions">Questions</a> ·
  <a href="docs/deploy.md">Self-hosting</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#support-pass1">Support</a>
</p>

---

pass1 encrypts your vault in the browser before sending it anywhere. The server only stores ciphertext it can't read.

- **Private:** everything is encrypted on your device, site names and URLs included.
- **Simple:** search, favorites, a password generator and password health checks.
- **Careful:** standard cryptography only (Argon2id, AES-256-GCM), a strict Content Security Policy and a published security review.
- **Yours:** open source, and you can host it on your own server.

> 🚧 Work in progress. See the [roadmap](#roadmap).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshot-vault-dark.png">
  <img alt="The pass1 vault: a list of logins with password health badges, and one item open" src="docs/assets/screenshot-vault.png">
</picture>

<table>
  <tr>
    <td width="50%"><picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshot-register-dark.png">
      <img alt="Creating a vault from the sign-up link: the email filled in from the link, a master password strength meter and a warning that there is no password reset" src="docs/assets/screenshot-register.png">
    </picture></td>
    <td>Creating a vault from the link in the sign-up email. There is no password reset, because the server never sees the master password.<br><br><sub>Screenshots use demo data.</sub></td>
  </tr>
</table>

## How it works

```
master password
      │  Argon2id, with your salt
      ▼
master key  (never leaves your device)
      │  HKDF
      ├─────────────────────────┐
      ▼                         ▼
encryption key              auth key ──► sent to the server,
      │                                  which stores Argon2id(auth key)
      ▼
unwraps a random vault key (stored encrypted on the server)
      │
      ▼
encrypts each item with AES-256-GCM
  · a random IV
  · the item ID as associated data
  · name, URL, username, password and notes, padded
```

- **The server never sees your master password or any plaintext.** It gets an auth key that can't be used to work out the encryption key.
- **Whole items are encrypted**, site names and URLs included.
- **One vault key, wrapped by your master key.** Changing the master password re-wraps that key instead of re-encrypting every item.
- **Padding.** Each item is padded to a multiple of 256 bytes, so its size doesn't reveal how long a password is.
- **Bound to its ID.** If the server swaps two items, decryption fails instead of showing the wrong password.
- **Versioned.** Every stored blob carries a format version, and a pinned test vector keeps existing vaults decrypting.
- **Standard primitives only:** Argon2id (`hash-wasm`), HKDF-SHA256 and AES-256-GCM (Web Crypto API).

Every finding and accepted risk is in the [security review](docs/security-review.md).

## Threat model

**pass1 protects against:**

- A database leak or server breach
- A server operator trying to read vaults
- Traffic interception
- Guessing a master password through the login form, from one machine or many
- Creating accounts in bulk: each sign-up costs about a second of computing
- Finding out which emails have accounts: sign-up always says "check your inbox", and the email tells the owner what happened

**pass1 does not protect against:**

- Malware or a keylogger on your device
- A weak master password: Argon2id slows guessing but can't prevent it
- A compromised server sending malicious JavaScript to the web app. Every web-based password manager has this limit. The desktop app ships its own code, so it isn't affected.
- A malicious server rolling an item back to an older version, or hiding an item
- Someone who can unlock your phone with their face or finger, if you turned on Face ID or Touch ID for pass1 (off by default)
- Your old master password opening the offline copy on a phone that hasn't been online since you changed it

### What the server can see

**It sees:**

- Your email address
- For one hour, any email address someone asked to sign up with
- How many items you have, and their padded sizes
- When each item was created, changed, trashed or deleted. Deleted IDs are kept so your other devices can remove them too.
- For each logged-in device, its browser or device name and when it was last used

**It never sees** item names, websites, usernames, passwords or notes. It doesn't log IP addresses.

### There is no account recovery

If you lose your master password, your vault can't be decrypted, by anyone. That's what zero knowledge means.

## Questions

### Can the pass1 server read my passwords?

No. Your vault is encrypted on your device with a key derived from your master password, which never leaves it. The server stores only ciphertext, item names and websites included. See [How it works](#how-it-works).

### What if I forget my master password?

Your vault can't be recovered. There's no reset, because the server never knows your master password. Choose a long passphrase you'll remember, and keep a copy somewhere safe.

### Is pass1 safe to use today?

It's a work in progress. The whole app has had a security review, with every finding fixed or written down in [docs/security-review.md](docs/security-review.md). It hasn't had an independent audit yet; that's on the [roadmap](#roadmap).

### Can I host it myself?

Yes. It runs on one Linux server with Docker Compose: HTTPS, the app, Postgres and daily backups. See [Deploying pass1](docs/deploy.md).

### Can I import my passwords?

Yes, from Chrome, Edge, Safari, Bitwarden and 1Password, and from pass1's own encrypted export.

### Does it work on my phone?

Yes, in your phone's browser: the vault adapts to small screens. First versions of an iPhone app with AutoFill and a Chrome extension are built, but they aren't in the App Store or the Chrome Web Store yet. You can run them from source (see [Getting started](#getting-started)). Progress is in the [cross-platform roadmap](docs/cross-platform-roadmap.md).

### Is it free?

The code is open source under the MIT license, and hosting it yourself costs nothing. A hosted service with free and paid [plans](docs/plans.md) is being prepared; the paid features aren't built yet.

### How is it different from Bitwarden or 1Password?

At its core it works the same way: your vault is encrypted on your device. pass1 aims to be small and easy to review, with standard cryptography only, a strict Content Security Policy and a threat model that says plainly what it doesn't protect against.

## Getting started

You need Node.js 22 or later.

```bash
npm install
npm test            # run all tests
npm run dev:api     # API on http://localhost:3000, no database setup needed
npm run dev:web     # web app on http://localhost:5173
```

The development database lives in `apps/api/data/pglite`.

**Other apps**, all using the API on localhost:3000 (start `dev:api` first):

```bash
npm run dev:desktop               # desktop app (Electron)
npm run ios -w @pass1/mobile      # iPhone app in the iOS Simulator (needs Xcode and CocoaPods)
npm run build -w @pass1/extension # Chrome extension, built into apps/extension/dist
```

- To point the iPhone app at another server, set `EXPO_PUBLIC_PASS1_SERVER_URL`.
- To load the extension, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `apps/extension/dist`.

**Browser tests**, which need Mailpit to catch sign-up emails:

```bash
npm run mail:dev    # once: starts Mailpit in Docker to catch sign-up emails (http://localhost:8025)
npm run test:e2e    # builds, then runs the browser tests in your installed Google Chrome
```

**The iOS AutoFill extension's vault reader** (macOS only):

```bash
cd apps/mobile/autofill && swift test
```

To deploy to a server, see [docs/deploy.md](docs/deploy.md).

## Project structure

```
packages/crypto   Key derivation, vault key wrapping and item encryption, on any platform's
                  crypto provider that passes the conformance checks
packages/shared   zod schemas for API requests and responses, plan limits
packages/core     Shared by every app, with no browser or React code: API client, sync,
                  search, password health, importers
apps/api          Fastify REST API, Drizzle ORM on Postgres (PGlite in development)
apps/web          React + Vite web app
apps/desktop      Electron desktop app, serving the web build from inside the app
apps/mobile       Expo (React Native) iPhone app, its native modules, and the iOS AutoFill
                  extension in Swift (autofill/)
apps/extension    Chrome extension (Manifest V3): log in, unlock, fill and copy
apps/e2e          Playwright tests against the production build
```

## Roadmap

The core app is built: vault, crypto, import and export, sessions, a strict CSP, end-to-end tests, Docker deployment and a security review. First versions of the iPhone app and the Chrome extension are built too. The full list is in [What's built](docs/progress.md).

Next:

- [ ] One real checkout through Paddle's sandbox ([docs/deploy.md](docs/deploy.md#billing-with-paddle))
- [ ] Paid features: TOTP codes, breach report (HIBP k-anonymity), file attachments, emergency access
- [ ] Error tracking (Sentry or similar, with nothing sensitive in reports)
- [ ] A landing page that explains the security model in plain words
- [ ] Terms of service and a privacy policy
- [ ] `security.txt`, a vulnerability disclosure policy and a status page
- [ ] Reproducible builds, with a published hash of every release
- [ ] TOTP 2FA and passkeys for logging in
- [ ] Firefox and Safari extensions
- [ ] Independent security audit, with the report published

## Contributing

Issues and pull requests are welcome. Start with [Getting started](#getting-started); `npm test` runs everything.

**Found a security issue?** Report it privately, as described in [SECURITY.md](SECURITY.md), not in a public issue.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): what changed, in plain words`.

- **Examples:** `feat(vault): sync only what changed`, `fix(api): refuse an expired session`
- **Types:** `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`
- **Scopes:** the package or app (`crypto`, `shared`, `core`, `api`, `web`, `desktop`, `mobile`, `extension`, `e2e`, `deploy`), or an area such as `vault` or `billing`
- **Security fixes:** use `fix(security):` once the issue is public

## Support pass1

pass1 is open source, and it stays open source. If you find it useful, you can:

- **[Buy me a coffee](https://buymeacoffee.com/dincertekin)** to keep the work going
- **Star it on GitHub**, so more people find it
- **Tell a friend** who still reuses passwords

Thank you!

## License

[MIT](./LICENSE) © Dinçer Tekin
