/// <reference types="node" />
// Writes Tests/Pass1VaultReaderTests/Fixtures/vault-cache.json: an offline vault file made by
// the real TypeScript crypto, so the Swift reader is tested against what the app writes.
// Run from the repository root: npx tsx apps/mobile/autofill/make-fixture.mts

import { createVaultCrypto, webCryptoProvider } from "@pass1/crypto";
import { writeFileSync } from "node:fs";

const vault = createVaultCrypto(webCryptoProvider);
// Small settings keep the Swift tests fast; the reader accepts anything the app's crypto module does.
const KDF = { memoryKiB: 1024, iterations: 1, parallelism: 1 };
const PASSWORD = "fixture master password";

const salt = vault.generateSalt();
const { encryptionKey } = await vault.deriveKeys(PASSWORD, salt, KDF);
const { vaultKey, wrappedVaultKey } = await vault.createVaultKey(encryptionKey);

async function row(id: string, item: object, deletedAt: number | null = null) {
  return { id, revision: 1, createdAt: 0, updatedAt: 0, deletedAt, data: await vault.encryptItem(vaultKey, id, item as never) };
}

const github = await row("00000000-0000-4000-8000-000000000001", { name: "GitHub", username: "ada", password: "gh-pass", url: "https://github.com/login" });
const bank = await row("00000000-0000-4000-8000-000000000002", { name: "Bank", username: "ada@example.com", password: "bank-pass", url: "www.bank.example" });
const oldForum = await row("00000000-0000-4000-8000-000000000003", { name: "Old forum", password: "x" }, 5);
// The same ciphertext under another ID: it must not open, so it's left out.
const tampered = { ...github, id: "00000000-0000-4000-8000-000000000004" };
const mailId = "00000000-0000-4000-8000-000000000005";
const mail = { kind: "save", id: mailId, baseRevision: null, savedAt: 9, data: await vault.encryptItem(vaultKey, mailId, { name: "Mail", username: "ada", password: "mail-pass", url: "mail.example" } as never) };

const file = {
  format: 1,
  account: { user: { id: "00000000-0000-4000-8000-0000000000aa", email: "ada@example.com", plan: "free" }, kdfSalt: salt, kdfParams: KDF, wrappedVaultKey },
  version: 4,
  rows: [github, bank, oldForum, tampered],
  // Made offline: a new item, and Bank moved to the trash.
  pending: [mail, { kind: "trash", id: bank.id, savedAt: 10 }],
};
writeFileSync(new URL("./Tests/Pass1VaultReaderTests/Fixtures/vault-cache.json", import.meta.url), JSON.stringify(file, null, 2) + "\n");
