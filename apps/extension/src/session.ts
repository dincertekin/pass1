// The extension's session: which server, who's logged in, and whether the vault is open.
// Plain TypeScript with every dependency passed in, so session.test.ts runs it on Node.
//
// Where things live:
// - chrome.storage.local (on disk): the server, the session token and the account details that
//   unlocking needs (salt, KDF settings, wrapped vault key). Nothing that decrypts the vault.
// - chrome.storage.session (memory only, the extension's own pages only): the vault key, while
//   unlocked. The popup closes every time it loses focus, so the key has to live outside it.
//   It's dropped AUTO_LOCK_MS after the last use, when the computer locks, and when the browser quits.

import { fetchChangesSince, ApiRequestError, type ApiClient, type VaultEntry } from "@pass1/core";
import type { DerivedKeys, KdfParams, VaultCrypto } from "@pass1/crypto";
import { storedSize, type AccountResponse } from "@pass1/shared";
import { STORAGE_KEYS } from "./storage-keys";

// Like the web app's default auto-lock: 15 minutes without using pass1.
export const AUTO_LOCK_MS = 15 * 60 * 1000;


/** One storage area: chrome.storage.local or .session in the extension, a Map in tests. */
export interface Store {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface ExtensionDeps {
  local: Store;
  session: Store;
  /** An API client for the server, sending the token when there is one. */
  createApi(serverUrl: string, token: string | null): ApiClient;
  vault: VaultCrypto<CryptoKey>;
  /** Argon2id and HKDF; in a Web Worker in the popup, so it stays responsive. */
  deriveKeys(password: string, salt: string, params: KdfParams): Promise<DerivedKeys>;
  /** Asks the background worker to lock at this time (chrome.alarms), in case the popup isn't open. */
  scheduleLock(atMs: number): Promise<void>;
  now(): number;
  /** Shown in Settings > Devices on the web, e.g. "pass1 extension, Chrome on macOS". */
  deviceName: string;
}

export type Account = Omit<AccountResponse, "sessionToken">;

export type ExtensionState =
  | { status: "noServer" }
  | { status: "loggedOut"; serverUrl: string }
  | { status: "locked"; serverUrl: string; account: Account }
  | { status: "unlocked"; serverUrl: string; account: Account; vaultKey: CryptoKey };

/** Where the extension stands right now. Each use while unlocked pushes the auto-lock back. */
export async function readState(deps: ExtensionDeps): Promise<ExtensionState> {
  const serverUrl = (await deps.local.get(STORAGE_KEYS.server)) as string | undefined;
  if (!serverUrl) return { status: "noServer" };
  const account = (await deps.local.get(STORAGE_KEYS.account)) as Account | undefined;
  const token = await deps.local.get(STORAGE_KEYS.token);
  if (!account || !token) return { status: "loggedOut", serverUrl };

  const rawKey = (await deps.session.get(STORAGE_KEYS.vaultKey)) as string | undefined;
  const lockAt = (await deps.session.get(STORAGE_KEYS.lockAt)) as number | undefined;
  // Checked here too, in case the alarm didn't fire (the computer was asleep, say).
  if (!rawKey || !lockAt || deps.now() >= lockAt) {
    await lock(deps);
    return { status: "locked", serverUrl, account };
  }
  const raw = Uint8Array.from(atob(rawKey), (char) => char.charCodeAt(0));
  const vaultKey = await deps.vault.importVaultKey(raw);
  raw.fill(0);
  await pushBackAutoLock(deps);
  return { status: "unlocked", serverUrl, account, vaultKey };
}

/**
 * Remembers the server. Input: an address already checked (parseServerAddress, and the person's
 * permission to reach it). A new server means a new account, so any session is forgotten.
 */
export async function chooseServer(deps: ExtensionDeps, serverUrl: string): Promise<void> {
  await forgetSession(deps);
  await deps.local.set(STORAGE_KEYS.server, serverUrl);
}

/**
 * Logs in. Input: the server, email and master password. Output: the unlocked state.
 * Throws ApiRequestError (wrong password, offline) for the popup to show.
 */
export async function logIn(deps: ExtensionDeps, serverUrl: string, email: string, masterPassword: string): Promise<ExtensionState> {
  const api = deps.createApi(serverUrl, null);
  const { kdfSalt, kdfParams } = await api.prelogin(email);
  const { authKey, encryptionKey } = await deps.deriveKeys(masterPassword, kdfSalt, kdfParams);
  const { sessionToken, ...account } = await api.login(email, authKey, { deviceName: deps.deviceName });
  if (!sessionToken) throw new Error("The server didn't send a session token");
  await deps.local.set(STORAGE_KEYS.token, sessionToken);
  await deps.local.set(STORAGE_KEYS.account, account);
  return { status: "unlocked", serverUrl, account, vaultKey: await keepVaultKey(deps, encryptionKey, account) };
}

/**
 * Unlocks with the master password, without the server. Output: the unlocked state.
 * Throws DecryptionError for a wrong password.
 */
export async function unlock(deps: ExtensionDeps, state: { serverUrl: string; account: Account }, masterPassword: string): Promise<ExtensionState> {
  const { encryptionKey } = await deps.deriveKeys(masterPassword, state.account.kdfSalt, state.account.kdfParams);
  return { status: "unlocked", serverUrl: state.serverUrl, account: state.account, vaultKey: await keepVaultKey(deps, encryptionKey, state.account) };
}

/** Locks: the vault key leaves the browser's memory. */
export async function lock(deps: ExtensionDeps): Promise<void> {
  await deps.session.remove([STORAGE_KEYS.vaultKey, STORAGE_KEYS.lockAt]);
}

/** Logs out here and on the server. The token is forgotten even if the server can't be reached. */
export async function logOut(deps: ExtensionDeps, serverUrl: string): Promise<ExtensionState> {
  const token = (await deps.local.get(STORAGE_KEYS.token)) as string | undefined;
  if (token) await deps.createApi(serverUrl, token).logout().catch(() => {});
  await forgetSession(deps);
  return { status: "loggedOut", serverUrl };
}

/**
 * The vault's logins, decrypted, not in the trash. Input: the unlocked state.
 * When the server says the session is over (logged out elsewhere, password changed), this
 * extension logs out too and throws, so the popup shows the login screen.
 */
export async function loadLogins(deps: ExtensionDeps, state: Extract<ExtensionState, { status: "unlocked" }>): Promise<VaultEntry[]> {
  const token = (await deps.local.get(STORAGE_KEYS.token)) as string;
  try {
    const { items } = await fetchChangesSince(deps.createApi(state.serverUrl, token), 0);
    const live = items.filter((row) => row.deletedAt === null);
    return Promise.all(
      live.map(async (row) => {
        const entry = { id: row.id, revision: row.revision, updatedAt: row.updatedAt, deletedAt: row.deletedAt, size: storedSize(row.data) };
        try {
          return { ...entry, item: await deps.vault.decryptItem(state.vaultKey, row.id, row.data) };
        } catch {
          // Corrupted or tampered with: shown as unreadable, never as someone else's data.
          return { ...entry, item: null };
        }
      }),
    );
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "UNAUTHENTICATED") await forgetSession(deps);
    throw error;
  }
}

/** Opens the vault key and keeps its bytes in memory-only session storage. Output: a key that can't be read back. */
async function keepVaultKey(deps: ExtensionDeps, encryptionKey: CryptoKey, account: Account): Promise<CryptoKey> {
  const raw = await deps.vault.unwrapVaultKeyBytes(encryptionKey, account.wrappedVaultKey);
  try {
    await deps.session.set(STORAGE_KEYS.vaultKey, btoa(String.fromCharCode(...raw)));
    await pushBackAutoLock(deps);
    return await deps.vault.importVaultKey(raw);
  } finally {
    raw.fill(0);
  }
}

async function pushBackAutoLock(deps: ExtensionDeps) {
  const lockAt = deps.now() + AUTO_LOCK_MS;
  await deps.session.set(STORAGE_KEYS.lockAt, lockAt);
  await deps.scheduleLock(lockAt);
}

async function forgetSession(deps: ExtensionDeps) {
  await deps.local.remove([STORAGE_KEYS.token, STORAGE_KEYS.account]);
  await lock(deps);
}
