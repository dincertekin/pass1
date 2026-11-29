// Changes made on the phone while the server can't be reached. They're kept with the offline
// copy (vault-cache.ts), already encrypted, and sent in order once the server answers again
// (sendPendingChanges in session.ts).

import { encryptedBlobSchema, type EncryptedBlob, type VaultItemResponse } from "@pass1/shared";

export type PendingChange =
  /** A new item (baseRevision null) or an edit of the revision it was based on. */
  | { kind: "save"; id: string; baseRevision: number | null; data: EncryptedBlob; savedAt: number }
  | { kind: "trash" | "restore"; id: string; savedAt: number };

/**
 * Adds a change to the end of the queue.
 * Input: the queue and the change. Output: the new queue.
 * A second save of the same item replaces the first one's contents but keeps its base revision
 * and place, so two offline edits of one item don't conflict with each other.
 */
export function enqueue(queue: PendingChange[], change: PendingChange): PendingChange[] {
  if (change.kind !== "save") return [...queue, change];
  const index = queue.findIndex((pending) => pending.kind === "save" && pending.id === change.id);
  if (index === -1) return [...queue, change];
  const earlier = queue[index] as Extract<PendingChange, { kind: "save" }>;
  const merged = { ...change, baseRevision: earlier.baseRevision };
  return queue.map((pending, position) => (position === index ? merged : pending));
}

/**
 * The rows as this phone should show them: the server's, with the waiting changes on top.
 * Input: the cached rows and the queue. Output: the rows to decrypt and show.
 * A new item that hasn't reached the server yet gets revision 0.
 */
export function withPendingChanges(rows: VaultItemResponse[], queue: PendingChange[]): VaultItemResponse[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const change of queue) {
    const existing = byId.get(change.id);
    if (change.kind === "save") {
      const revision = change.baseRevision ?? 0;
      byId.set(change.id, { id: change.id, revision, data: change.data, createdAt: existing?.createdAt ?? change.savedAt, updatedAt: change.savedAt, deletedAt: existing?.deletedAt ?? null });
    } else if (existing) {
      byId.set(change.id, { ...existing, deletedAt: change.kind === "trash" ? change.savedAt : null, updatedAt: change.savedAt });
    }
  }
  return [...byId.values()];
}

/**
 * Reads a stored queue back. Input: what was stored. Output: the queue, or null when anything in
 * it is malformed (the cache is then ignored as a whole, like any damaged cache).
 */
export function parsePendingChanges(value: unknown): PendingChange[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const queue: PendingChange[] = [];
  for (const candidate of value as Record<string, unknown>[]) {
    const { kind, id, savedAt } = candidate ?? {};
    if (typeof id !== "string" || !Number.isSafeInteger(savedAt)) return null;
    if (kind === "trash" || kind === "restore") {
      queue.push({ kind, id, savedAt: savedAt as number });
      continue;
    }
    const data = encryptedBlobSchema.safeParse(candidate.data);
    const baseRevision = candidate.baseRevision;
    const validBase = baseRevision === null || (Number.isSafeInteger(baseRevision) && (baseRevision as number) >= 1);
    if (kind !== "save" || !data.success || !validBase) return null;
    queue.push({ kind, id, baseRevision: baseRevision as number | null, data: data.data, savedAt: savedAt as number });
  }
  return queue;
}
