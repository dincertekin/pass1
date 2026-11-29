// Reading and changing the vault on the phone, online or not.
//
// The vault is kept on the phone, still encrypted (vault-cache.ts). Online, a sync fetches only
// what changed since the last one. A change that can't reach the server waits in a queue with
// the offline copy (offline-queue.ts) and is sent, in order, the next time the server answers.
// Nothing made offline is ever dropped or allowed to overwrite someone else's newer edit:
// - The phone syncs before sending, so it can tell its own earlier write (identical ciphertext,
//   whose answer was lost) from another device's, and doesn't send it twice.
// - If another device changed the item meanwhile, the phone's version is kept as a new item
//   named "(from this phone)". If the item was deleted forever elsewhere, it comes back.
// Deleting forever is the one change that needs the server: it can't be undone.

import { ApiRequestError, fetchChangesSince, type VaultEntry } from "@pass1/core";
import type { VaultCrypto, VaultItem } from "@pass1/crypto";
import { storedSize, type VaultItemResponse } from "@pass1/shared";
import { enqueue, withPendingChanges, type PendingChange } from "./offline-queue";
import type { Account, SessionDeps } from "./session";
import { applyChanges, readCache, writeCache, type VaultCache } from "./vault-cache";

/** The vault as this phone shows it. */
export interface LoadedVault {
  entries: VaultEntry[];
  /** The server couldn't be reached, so this is the copy on the phone. */
  offline: boolean;
  /** Changes made here that haven't reached the server yet. */
  pendingCount: number;
  /** Why waiting changes couldn't be sent although the server answered (a full plan, say), or null. */
  sendError: unknown;
}

/**
 * Sends waiting changes, brings the vault up to date, and decrypts it.
 * Input: the account and its vault key. Output: the entries and how up to date they are.
 * Throws only when the server can't be reached and nothing is cached.
 */
export async function loadVault<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key): Promise<LoadedVault> {
  let synced: VaultCache | null = null;
  let unreachable: unknown = null;
  let sendError: unknown = null;
  try {
    synced = await syncCache(deps, account);
    await sendPendingChanges(deps, account, vaultKey);
  } catch (error) {
    if (error instanceof SendError) sendError = error.cause;
    else if (isUnreachable(error)) unreachable = error;
    else throw error;
  }
  // The synced copy in memory covers a phone whose cache can't be stored or read back.
  const cached = (await readCache(deps.cache, account.user.id)) ?? synced;
  if (!cached) throw unreachable;
  const rows = withPendingChanges(cached.rows, cached.pending);
  return { entries: await decryptRows(deps.vault, vaultKey, rows), offline: unreachable !== null, pendingCount: cached.pending.length, sendError };
}

/**
 * Saves an item: a new one when `existing` is null, otherwise an edit of it.
 * Input: the account, vault key, the entry being edited (or null) and the item.
 * Output: the entry as this phone now shows it. Offline, the change waits in the queue.
 * Online, an edit based on an old revision is refused with CONFLICT (see isConflict) instead of
 * overwriting another device's newer version.
 */
export async function saveItem<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key, existing: VaultEntry | null, item: VaultItem): Promise<VaultEntry> {
  // Made here, before encrypting, because the ID is bound into the ciphertext.
  const id = existing?.id ?? deps.vault.newItemId();
  const data = await deps.vault.encryptItem(vaultKey, id, item);
  const baseRevision = existing && existing.revision > 0 ? existing.revision : null;
  const send = () => (baseRevision === null ? deps.api.createItem({ id, data }) : deps.api.updateItem(id, { data, revision: baseRevision }));
  const sent = await writeOrQueue(deps, account, vaultKey, { kind: "save", id, baseRevision, data, savedAt: deps.now() }, send);
  return sent ? toEntry(sent, item) : entryFromCache(deps, account, id, item);
}

/** Moves an item to the trash, now or once the server answers. Output: the entry as it now shows. */
export async function trashItem<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key, entry: VaultEntry): Promise<VaultEntry> {
  const sent = await writeOrQueue(deps, account, vaultKey, { kind: "trash", id: entry.id, savedAt: deps.now() }, () => deps.api.trashItem(entry.id));
  return sent ? toEntry(sent, entry.item) : entryFromCache(deps, account, entry.id, entry.item);
}

/** Takes an item out of the trash, now or once the server answers. Output: the entry as it now shows. */
export async function restoreItem<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key, entry: VaultEntry): Promise<VaultEntry> {
  const sent = await writeOrQueue(deps, account, vaultKey, { kind: "restore", id: entry.id, savedAt: deps.now() }, () => deps.api.restoreItem(entry.id));
  return sent ? toEntry(sent, entry.item) : entryFromCache(deps, account, entry.id, entry.item);
}

/** Deletes an item from the server and this phone, on every device. Needs the server; can't be undone. */
export async function deleteForever<Key>(deps: SessionDeps<Key>, account: Account, entry: VaultEntry): Promise<void> {
  await deps.api.deleteItem(entry.id);
  await updateCache(deps, account, (cached) => ({
    ...cached,
    rows: applyChanges(cached.rows, { items: [], deletedIds: [entry.id], replacesAll: false }),
    pending: cached.pending.filter((change) => change.id !== entry.id),
  }));
}

/** How many changes made on this phone are waiting for the server. */
export async function pendingChangeCount<Key>(deps: SessionDeps<Key>, account: Account): Promise<number> {
  return (await readCache(deps.cache, account.user.id))?.pending.length ?? 0;
}

/** True when a save was refused because the item changed on another device. */
export function isConflict(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === "CONFLICT";
}

/**
 * True when the server couldn't answer: no network (status 0) or the server is down (5xx).
 * Those fall back to the cache. Anything else, like a refused session, must not.
 */
export function isUnreachable(error: unknown): boolean {
  return error instanceof ApiRequestError && (error.status === 0 || error.status >= 500);
}

/** Waiting changes couldn't be sent for a reason other than the network. `cause` says why. */
class SendError extends Error {}

/**
 * Sends a change right away, or queues it. Queued when the server can't be reached, and also
 * when earlier changes are still waiting, so changes always reach the server in order.
 * Output: the server's row when it was sent right away, otherwise null.
 */
async function writeOrQueue<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key, change: PendingChange, send: () => Promise<VaultItemResponse>): Promise<VaultItemResponse | null> {
  const cached = await readCache(deps.cache, account.user.id);
  if (!cached || cached.pending.length === 0) {
    try {
      const row = await send();
      await updateCache(deps, account, (current) => ({ ...current, rows: applyChanges(current.rows, { items: [row], deletedIds: [], replacesAll: false }) }));
      return row;
    } catch (error) {
      // Without an offline copy there's nowhere to keep the change, so the screen shows the error.
      if (!cached || !isUnreachable(error)) throw error;
    }
  }
  await updateCache(deps, account, (current) => ({ ...current, pending: enqueue(current.pending, change) }));
  if (cached && cached.pending.length > 0) {
    await syncCache(deps, account)
      .then(() => sendPendingChanges(deps, account, vaultKey))
      .catch(() => {
        // Offline, or a change the server refuses: it stays queued, and the vault screen says so.
      });
  }
  return null;
}

/** Fetches what changed since the last sync into the cache. The queue is left as it is. Output: the new cache. */
async function syncCache<Key>(deps: SessionDeps<Key>, account: Account): Promise<VaultCache> {
  const cached = await readCache(deps.cache, account.user.id);
  const changes = await fetchChangesSince(deps.api, cached?.version ?? 0);
  // Read again: a save may have reached the cache while the sync was on the network.
  const latest = await readCache(deps.cache, account.user.id);
  const synced = { account, version: changes.version, rows: applyChanges(latest?.rows ?? [], changes), pending: latest?.pending ?? [] };
  await writeCache(deps.cache, synced);
  return synced;
}

// Two sends at once (a pull to refresh during a save) would send the same change twice.
const sending = new WeakMap<object, Promise<void>>();

/** Sends the queue, oldest first, one at a time. Stops when the server can't be reached. */
function sendPendingChanges<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key): Promise<void> {
  const previous = sending.get(deps.cache) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => sendQueue(deps, account, vaultKey));
  sending.set(deps.cache, next);
  return next;
}

async function sendQueue<Key>(deps: SessionDeps<Key>, account: Account, vaultKey: Key) {
  // The revision each item has after this phone's own sends, for later changes to the same item.
  const sentRevisions = new Map<string, number>();
  for (;;) {
    const cached = await readCache(deps.cache, account.user.id);
    const change = cached?.pending[0];
    if (!cached || !change) return;
    let rows: VaultItemResponse[];
    try {
      rows = await sendOne(deps, vaultKey, cached, change, sentRevisions);
    } catch (error) {
      if (isUnreachable(error)) throw error;
      throw new SendError("A waiting change was refused", { cause: error });
    }
    for (const row of rows) sentRevisions.set(row.id, row.revision);
    // Saved after every change, so what was sent stays sent if the app is closed halfway.
    await updateCache(deps, account, (current) => ({
      ...current,
      rows: applyChanges(current.rows, { items: rows, deletedIds: [], replacesAll: false }),
      pending: current.pending.slice(1),
    }));
  }
}

/** Sends one waiting change. Output: the rows it produced on the server (none when it no longer applies). */
async function sendOne<Key>(deps: SessionDeps<Key>, vaultKey: Key, cached: VaultCache, change: PendingChange, sentRevisions: Map<string, number>): Promise<VaultItemResponse[]> {
  const onServer = cached.rows.find((row) => row.id === change.id);
  if (change.kind !== "save") {
    // The item was deleted forever elsewhere: there's nothing left to trash or restore.
    if (!onServer && !sentRevisions.has(change.id)) return [];
    return [await (change.kind === "trash" ? deps.api.trashItem(change.id) : deps.api.restoreItem(change.id))];
  }
  // This phone's own earlier send already arrived; only its answer was lost.
  if (onServer && onServer.data.ciphertext === change.data.ciphertext) return [onServer];
  // Only send what this vault key made. Anyone able to write the offline file could otherwise
  // queue garbage that replaces a real item on the server.
  if (!(await opensWith(deps.vault, vaultKey, change))) return [];

  const revision = sentRevisions.get(change.id) ?? change.baseRevision;
  if (revision === null) return [await deps.api.createItem({ id: change.id, data: change.data })];
  if (!onServer) return [await keepAsNewItem(deps, vaultKey, change, false)];
  try {
    return [await deps.api.updateItem(change.id, { data: change.data, revision })];
  } catch (error) {
    // Deleted forever since the last sync: bring it back as it was edited here.
    if (error instanceof ApiRequestError && error.code === "NOT_FOUND") return [await keepAsNewItem(deps, vaultKey, change, false)];
    if (!isConflict(error)) throw error;
    return [await keepAsNewItem(deps, vaultKey, change, true)];
  }
}

/** True when a queued save decrypts with this vault key, which means this phone made it. */
async function opensWith<Key>(vault: VaultCrypto<Key>, vaultKey: Key, change: Extract<PendingChange, { kind: "save" }>): Promise<boolean> {
  try {
    await vault.decryptItem(vaultKey, change.id, change.data);
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves an offline edit as a new item, when the item it edited changed or vanished elsewhere.
 * Output: the new row. Marked "(from this phone)" when the other version still exists.
 */
async function keepAsNewItem<Key>(deps: SessionDeps<Key>, vaultKey: Key, change: Extract<PendingChange, { kind: "save" }>, markAsCopy: boolean) {
  const item = await deps.vault.decryptItem(vaultKey, change.id, change.data);
  const id = deps.vault.newItemId();
  const copy = markAsCopy ? { ...item, name: deps.copyName(item.name) } : item;
  return deps.api.createItem({ id, data: await deps.vault.encryptItem(vaultKey, id, copy) });
}

/** Changes the cache when there is one. */
async function updateCache<Key>(deps: SessionDeps<Key>, account: Account, change: (cached: VaultCache) => VaultCache) {
  const cached = await readCache(deps.cache, account.user.id);
  if (cached) await writeCache(deps.cache, change(cached));
}

/**
 * An entry as this phone now shows it, the waiting changes included.
 * Input: the item ID and its decrypted contents (already known, so nothing is decrypted again).
 */
async function entryFromCache<Key>(deps: SessionDeps<Key>, account: Account, id: string, item: VaultItem | null): Promise<VaultEntry> {
  const cached = await readCache(deps.cache, account.user.id);
  const row = cached ? withPendingChanges(cached.rows, cached.pending).find((candidate) => candidate.id === id) : undefined;
  // No offline copy (it's only made by the first sync): the change went straight to the server.
  if (!row) return { id, revision: 0, updatedAt: deps.now(), deletedAt: null, size: 0, item };
  return toEntry(row, item);
}

function toEntry(row: VaultItemResponse, item: VaultItem | null): VaultEntry {
  return { id: row.id, revision: row.revision, updatedAt: row.updatedAt, deletedAt: row.deletedAt, size: storedSize(row.data), item };
}

function decryptRows<Key>(vault: VaultCrypto<Key>, vaultKey: Key, rows: VaultItemResponse[]): Promise<VaultEntry[]> {
  return Promise.all(rows.map((row) => decryptRow(vault, vaultKey, row)));
}

async function decryptRow<Key>(vault: VaultCrypto<Key>, vaultKey: Key, row: VaultItemResponse): Promise<VaultEntry> {
  try {
    return toEntry(row, await vault.decryptItem(vaultKey, row.id, row.data));
  } catch {
    // Corrupted or tampered with: shown as unreadable, never as someone else's data.
    return toEntry(row, null);
  }
}
