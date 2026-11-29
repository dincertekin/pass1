import { describe, expect, it } from "vitest";
import { applyChanges } from "./vault-cache";

// How a sync folds into the cached rows. The rest of the cache is tested through the session
// (session.test.ts, "Opening the vault offline").

const blob = { v: 1, iv: "AAAAAAAAAAAAAAAA", ciphertext: "AAAA" } as never;
const row = (id: string, revision: number) => ({ id, revision, data: blob, createdAt: 0, updatedAt: 0, deletedAt: null });
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

describe("Folding a sync into the vault on this phone", () => {
  it("keeps an edit saved here when a slower sync brings the item's older version", () => {
    const rows = applyChanges([row(A, 3)], { items: [row(A, 2)], deletedIds: [], replacesAll: false });
    expect(rows.map((r) => r.revision)).toEqual([3]);
  });

  it("takes a newer version and new items from the server", () => {
    const rows = applyChanges([row(A, 1)], { items: [row(A, 2), row(B, 1)], deletedIds: [], replacesAll: false });
    expect(rows.map((r) => [r.id, r.revision])).toEqual([[A, 2], [B, 1]]);
  });

  it("starts over when the server sends the whole vault, as after a restore from backup", () => {
    const rows = applyChanges([row(A, 5)], { items: [row(B, 1)], deletedIds: [], replacesAll: true });
    expect(rows.map((r) => r.id)).toEqual([B]);
  });
});
