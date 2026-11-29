// Logging in, unlocking, locking and logging out on the phone. Plain TypeScript with every
// dependency passed in (API, crypto, keychain), so session.test.ts can run it on Node.
//
// The phone signs in with a bearer token (apps/api/src/auth/sessions.ts), kept in the iOS
// Keychain. Like the web, it keeps no keys at rest: unlocking always needs the master password,
// and locking drops the vault key from native memory.

import { DecryptionError, type VaultCrypto, type VaultItem } from "@pass1/crypto";
import { ApiRequestError, fetchChangesSince, type ApiClient, type VaultEntry } from "@pass1/core";
import { storedSize, type AccountResponse, type VaultItemResponse } from "@pass1/shared";

/** Where the session token lives: the Keychain in the app, memory in tests. */
export interface TokenStore {
  read(): Promise<string | null>;
  write(token: string | null): Promise<void>;
}

/** `Key` is the crypto provider's key type: a native handle (string) in the app, CryptoKey in tests. */
/** Optional unlock with Face ID or Touch ID (modules/pass1-crypto/ios/BiometricVault.swift). */
export interface Biometrics<Key> {
  /** "faceID" or "touchID" when it can be used on this device, otherwise null. */
  kind(): "faceID" | "touchID" | "opticID" | null;
  isOn(): boolean;
  turnOn(vaultKey: Key): Promise<void>;
  /** Output: the vault key, or null when the protected copy is gone (biometrics changed). Rejects when cancelled. */
  unlock(prompt: string): Promise<Key | null>;
  turnOff(): void;
}

export interface SessionDeps<Key = string> {
  api: ApiClient;
  vault: VaultCrypto<Key>;
  tokens: TokenStore;
  /** Tells the API client which token to send (it can't wait for the Keychain on every request). */
  useToken(token: string | null): void;
  /** Drops every key from native memory (Pass1Crypto.forgetKeys). */
  forgetKeys(): void;
  /** Shown in Settings > Devices on the web, e.g. "Ada's iPhone". */
  deviceName: string;
  biometrics: Biometrics<Key>;
}

/** What the server says about the account, without the token (that stays in the Keychain). */
export type Account = Omit<AccountResponse, "sessionToken">;

export type SessionState<Key = string> =
  | { status: "loggedOut" }
  | { status: "locked"; account: Account }
  | { status: "unlocked"; account: Account; vaultKey: Key };

/**
 * At app start: is there a session? Output: logged out, or locked (the master password unlocks).
 * Throws ApiRequestError when the server can't be reached, so the screen can offer a retry.
 */
export async function restoreSession<Key>(deps: SessionDeps<Key>): Promise<SessionState<Key>> {
  const token = await deps.tokens.read();
  if (!token) return { status: "loggedOut" };
  deps.useToken(token);
  try {
    return { status: "locked", account: withoutToken(await deps.api.me()) };
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "UNAUTHENTICATED") {
      await forgetToken(deps);
      return { status: "loggedOut" };
    }
    throw error;
  }
}

/**
 * Logs in with email and master password. Output: the unlocked session.
 * Throws ApiRequestError (wrong password, too many attempts, offline) for the screen to show.
 */
export async function logIn<Key>(deps: SessionDeps<Key>, email: string, masterPassword: string): Promise<SessionState<Key>> {
  const { kdfSalt, kdfParams } = await deps.api.prelogin(email);
  const { authKey, encryptionKey } = await deps.vault.deriveKeys(masterPassword, kdfSalt, kdfParams);
  const response = await deps.api.login(email, authKey, { deviceName: deps.deviceName });
  if (!response.sessionToken) throw new Error("The server didn't send a session token");
  await deps.tokens.write(response.sessionToken);
  deps.useToken(response.sessionToken);
  const account = withoutToken(response);
  return { status: "unlocked", account, vaultKey: await deps.vault.unwrapVaultKey(encryptionKey, account.wrappedVaultKey) };
}

/**
 * Unlocks on this device, without the server: the master password either decrypts the vault key
 * or it doesn't. Throws DecryptionError for a wrong password.
 */
export async function unlock<Key>(deps: SessionDeps<Key>, account: Account, masterPassword: string): Promise<SessionState<Key>> {
  const { encryptionKey } = await deps.vault.deriveKeys(masterPassword, account.kdfSalt, account.kdfParams);
  return { status: "unlocked", account, vaultKey: await deps.vault.unwrapVaultKey(encryptionKey, account.wrappedVaultKey) };
}

/**
 * Unlocks with Face ID or Touch ID. Output: the unlocked session, or null when biometric unlock
 * is no longer possible (it turned itself off after a biometric change), so the screen asks for
 * the master password. Rejects when the person cancels.
 */
export async function unlockWithBiometrics<Key>(deps: SessionDeps<Key>, account: Account, prompt: string): Promise<SessionState<Key> | null> {
  const vaultKey = await deps.biometrics.unlock(prompt);
  return vaultKey === null ? null : { status: "unlocked", account, vaultKey };
}

/** Locks: the vault key leaves native memory. Output: the locked session. */
export function lock<Key>(deps: SessionDeps<Key>, state: SessionState<Key>): SessionState<Key> {
  deps.forgetKeys();
  return state.status === "unlocked" ? { status: "locked", account: state.account } : state;
}

/** Logs out here and on the server. The token is forgotten even if the server can't be reached. */
export async function logOut<Key>(deps: SessionDeps<Key>): Promise<SessionState<Key>> {
  deps.forgetKeys();
  // The next person to log in on this phone mustn't inherit the biometric copy of this vault key.
  deps.biometrics.turnOff();
  await deps.api.logout().catch(() => {});
  await forgetToken(deps);
  return { status: "loggedOut" };
}

/** Input: the vault key. Output: every item, decrypted, sorted later by the screen. */
export async function loadVault<Key>(deps: SessionDeps<Key>, vaultKey: Key): Promise<VaultEntry[]> {
  const { items } = await fetchChangesSince(deps.api, 0);
  return Promise.all(items.map((row) => decryptRow(deps.vault, vaultKey, row)));
}

/**
 * Saves an item: a new one when `existing` is null, otherwise an edit of it.
 * Input: the vault key and the item. Output: the saved entry, as the server now has it.
 * An edit names the revision it's based on; if another device changed the item since, the
 * server refuses with CONFLICT (see isConflict) instead of overwriting the newer version.
 */
export async function saveItem<Key>(deps: SessionDeps<Key>, vaultKey: Key, existing: VaultEntry | null, item: VaultItem): Promise<VaultEntry> {
  if (existing) {
    const data = await deps.vault.encryptItem(vaultKey, existing.id, item);
    return toEntry(await deps.api.updateItem(existing.id, { data, revision: existing.revision }), item);
  }
  // Made here, before encrypting, because the ID is bound into the ciphertext.
  const id = deps.vault.newItemId();
  return toEntry(await deps.api.createItem({ id, data: await deps.vault.encryptItem(vaultKey, id, item) }), item);
}

/** Moves an item to the trash. Output: the entry as it now is. */
export async function trashItem<Key>(deps: SessionDeps<Key>, entry: VaultEntry): Promise<VaultEntry> {
  return toEntry(await deps.api.trashItem(entry.id), entry.item);
}

/** True when a save was refused because the item changed on another device. */
export function isConflict(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === "CONFLICT";
}

/** True when an error means the master password was wrong. */
export function isWrongPassword(error: unknown): boolean {
  return error instanceof DecryptionError;
}

async function forgetToken<Key>(deps: SessionDeps<Key>) {
  deps.useToken(null);
  await deps.tokens.write(null);
}

function withoutToken(response: AccountResponse): Account {
  const { sessionToken: _token, ...account } = response;
  return account;
}

function toEntry(row: VaultItemResponse, item: VaultItem | null): VaultEntry {
  return { id: row.id, revision: row.revision, updatedAt: row.updatedAt, deletedAt: row.deletedAt, size: storedSize(row.data), item };
}

async function decryptRow<Key>(vault: VaultCrypto<Key>, vaultKey: Key, row: VaultItemResponse): Promise<VaultEntry> {
  try {
    return toEntry(row, await vault.decryptItem(vaultKey, row.id, row.data));
  } catch {
    // Corrupted or tampered with: shown as unreadable, never as someone else's data.
    return toEntry(row, null);
  }
}
