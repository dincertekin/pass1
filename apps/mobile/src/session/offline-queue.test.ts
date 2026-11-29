import { describe, expect, it } from "vitest";
import { enqueue, parsePendingChanges, withPendingChanges, type PendingChange } from "./offline-queue";

// The queue's own rules. Sending it is tested through the session (session.test.ts,
// "Changing the vault offline").

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const blob = (ciphertext: string) => ({ v: 1 as const, iv: "AAAAAAAAAAAAAAAA", ciphertext });
const save = (id: string, baseRevision: number | null, ciphertext: string): PendingChange => ({ kind: "save", id, baseRevision, data: blob(ciphertext), savedAt: 5 });

describe("Queueing changes made offline", () => {
  it("merges a second save of an item into the first, keeping its place and base revision", () => {
    const queue = enqueue(enqueue([save(A, 3, "AAAA")], save(B, null, "BBBB")), save(A, 3, "CCCC"));
    expect(queue.map((change) => [change.id, change.kind === "save" && change.data.ciphertext])).toEqual([[A, "CCCC"], [B, "BBBB"]]);
  });

  it("shows waiting changes on top of the server's rows", () => {
    const row = { id: A, revision: 3, data: blob("AAAA"), createdAt: 1, updatedAt: 1, deletedAt: null };
    const rows = withPendingChanges([row], [save(A, 3, "CCCC"), { kind: "trash", id: A, savedAt: 9 }]);
    expect(rows).toEqual([{ ...row, data: blob("CCCC"), updatedAt: 9, deletedAt: 9 }]);
  });

  it("refuses a stored queue with anything malformed in it", () => {
    expect(parsePendingChanges(undefined)).toEqual([]);
    expect(parsePendingChanges([save(A, null, "AAAA")])).toHaveLength(1);
    expect(parsePendingChanges([{ kind: "save", id: A, baseRevision: 0, data: blob("AAAA"), savedAt: 5 }])).toBeNull();
    expect(parsePendingChanges([{ kind: "delete", id: A, savedAt: 5 }])).toBeNull();
  });
});
