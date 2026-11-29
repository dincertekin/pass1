// Logging in, unlocking, locking and logging out on the phone. Plain TypeScript with every
// dependency passed in (API, crypto, keychain), so session.test.ts can run it on Node.
//
// The phone signs in with a bearer token (apps/api/src/auth/sessions.ts), kept in the iOS
// Keychain. Like the web, it keeps no keys at rest: unlocking always needs the master password,
// and locking drops the vault key from native memory.
//
// The encrypted vault is kept on the phone (vault-cache.ts), so it opens and unlocks offline or
// while the server is down. Reading and changing items is in vault-sync.ts.

import { DecryptionError, DEFAULT_KDF_PARAMS, type VaultCrypto } from "@pass1/crypto";
import { ApiRequestError, type ApiClient } from "@pass1/core";
import type { AccountResponse, SessionInfo } from "@pass1/shared";
import { readAnyCache, readCache, writeCache, type CacheStore } from "./vault-cache";
import { isUnreachable } from "./vault-sync";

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
  /** The encrypted vault on this phone, for opening it offline. */
  cache: CacheStore;
  /** The time in milliseconds, like Date.now(). Passed in so tests can pin it. */
  now(): number;
  /** The name for an offline edit kept as a new item, e.g. "GitHub (from this phone)". */
  copyName(name: string): string;
}

/** What the server says about the account, without the token (that stays in the Keychain). */
export type Account = Omit<AccountResponse, "sessionToken">;

export type SessionState<Key = string> =
  | { status: "loggedOut" }
  | { status: "locked"; account: Account }
  | { status: "unlocked"; account: Account; vaultKey: Key };

/**
 * At app start: is there a session? Output: logged out, or locked (the master password unlocks).
 * When the server can't be reached, the account comes from the cache. Throws ApiRequestError
 * only when there's no cache either, so the screen can offer a retry.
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
      await deps.cache.write(null);
      return { status: "loggedOut" };
    }
    const cached = isUnreachable(error) ? await readAnyCache(deps.cache) : null;
    if (cached) return { status: "locked", account: cached.account };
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
  await deps.cache.write(null);
  return { status: "loggedOut" };
}

/**
 * Changes the master password. Input: the account, its vault key, the current and the new password.
 * Output: the account with its new key material. The vault key stays the same, so no item is
 * re-encrypted and Face ID keeps working; only the key's encrypted copy changes. The server logs
 * out every other device. A wrong current password throws DecryptionError before anything is sent.
 */
export async function changeMasterPassword<Key>(deps: SessionDeps<Key>, account: Account, currentPassword: string, newPassword: string): Promise<Account> {
  const current = await deps.vault.deriveKeys(currentPassword, account.kdfSalt, account.kdfParams);
  const newKdfSalt = deps.vault.generateSalt();
  const next = await deps.vault.deriveKeys(newPassword, newKdfSalt, DEFAULT_KDF_PARAMS);
  const newWrappedVaultKey = await deps.vault.rewrapVaultKey(current.encryptionKey, account.wrappedVaultKey, next.encryptionKey);
  // Check the new copy opens before replacing the old one on the server.
  await deps.vault.unwrapVaultKey(next.encryptionKey, newWrappedVaultKey);

  const updated = withoutToken(
    await deps.api.changePassword({ currentAuthKey: current.authKey, newAuthKey: next.authKey, newKdfSalt, newKdfParams: DEFAULT_KDF_PARAMS, newWrappedVaultKey }),
  );
  // Otherwise the old password would still unlock the offline copy on this phone.
  const cached = await readCache(deps.cache, account.user.id);
  if (cached) await writeCache(deps.cache, { ...cached, account: updated });
  return updated;
}

/** Everywhere this account is logged in. Output: one entry per session, this phone's marked `current`. */
export async function listDevices<Key>(deps: SessionDeps<Key>): Promise<SessionInfo[]> {
  return (await deps.api.listSessions()).sessions;
}

/** Logs one other device out. */
export async function logOutDevice<Key>(deps: SessionDeps<Key>, sessionId: string): Promise<void> {
  await deps.api.revokeSession(sessionId);
}

/** Logs out every device except this phone. */
export async function logOutOtherDevices<Key>(deps: SessionDeps<Key>): Promise<void> {
  await deps.api.revokeOtherSessions();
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
