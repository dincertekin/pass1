// The vault kept on the phone, so it opens without a network. It holds what the server sent,
// still encrypted: the item rows, the sync position, and the account details unlocking needs
// (salt, KDF settings, the wrapped vault key). No key and no plaintext is ever written here.
//
// The file itself is written by modules/pass1-vault-cache with iOS's strongest file protection
// and kept out of backups. Everything read back is checked against the server's schemas, so a
// damaged or tampered file is ignored instead of trusted.

import type { VaultChanges } from "@pass1/core";
import { accountResponseSchema, vaultItemResponseSchema, type VaultItemResponse } from "@pass1/shared";
import { parsePendingChanges, type PendingChange } from "./offline-queue";
import type { Account } from "./session";

/** Bump when the shape below changes; an older file is then ignored and the vault synced again. */
const CACHE_FORMAT = 1;

/** Where the cache lives: a protected file in the app, memory in tests. */
export interface CacheStore {
  read(): Promise<string | null>;
  /** null deletes the cache. */
  write(text: string | null): Promise<void>;
}

export interface VaultCache {
  account: Account;
  /** The vault version these rows are up to date with: the next sync asks for changes after it. */
  version: number;
  rows: VaultItemResponse[];
  /** Changes made here while the server couldn't be reached, oldest first (offline-queue.ts). */
  pending: PendingChange[];
}

const rowsSchema = vaultItemResponseSchema.array();

/**
 * Reads the cache of one account.
 * Input: the store and the account's user ID. Output: the cache, or null when there is none,
 * it belongs to someone else, it's from an older app version, or it doesn't pass the schemas.
 */
export async function readCache(store: CacheStore, userId: string): Promise<VaultCache | null> {
  let parsed: { format?: unknown; account?: unknown; version?: unknown; rows?: unknown; pending?: unknown };
  try {
    const text = await store.read();
    if (text === null) return null;
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (parsed.format !== CACHE_FORMAT) return null;
  const account = accountResponseSchema.safeParse(parsed.account);
  const rows = rowsSchema.safeParse(parsed.rows);
  const pending = parsePendingChanges(parsed.pending);
  const version = parsed.version;
  if (!account.success || !rows.success || !pending || !Number.isSafeInteger(version) || (version as number) < 0) return null;
  if (account.data.user.id !== userId) return null;
  const { sessionToken: _token, ...withoutToken } = account.data;
  return { account: withoutToken, version: version as number, rows: rows.data, pending };
}

/** Reads the cache whoever it belongs to. Used at app start, before the account is known. */
export async function readAnyCache(store: CacheStore): Promise<VaultCache | null> {
  try {
    const text = await store.read();
    const userId = text === null ? null : (JSON.parse(text) as { account?: { user?: { id?: unknown } } }).account?.user?.id;
    return typeof userId === "string" ? readCache(store, userId) : null;
  } catch {
    return null;
  }
}

/** Writes the cache, replacing what was there. */
export async function writeCache(store: CacheStore, cache: VaultCache): Promise<void> {
  await store.write(JSON.stringify({ format: CACHE_FORMAT, ...cache }));
}

/**
 * Folds a sync into the cached rows.
 * Input: the cached rows and the changes from the server. Output: the new rows.
 * Like mergeSyncedEntries in @pass1/core: the higher revision wins, so a slow sync can't
 * undo a save that reached the cache after it started.
 */
export function applyChanges(rows: VaultItemResponse[], changes: Pick<VaultChanges, "items" | "deletedIds" | "replacesAll">): VaultItemResponse[] {
  const byId = new Map(changes.replacesAll ? [] : rows.map((row) => [row.id, row]));
  for (const row of changes.items) {
    const existing = byId.get(row.id);
    if (existing && existing.revision > row.revision) continue;
    byId.set(row.id, row);
  }
  for (const id of changes.deletedIds) byId.delete(id);
  return [...byId.values()];
}
