import { findReused, healthScoreKey, strengthFromScore, type ItemHealth, type VaultEntry } from "@pass1/core";
import { useEffect, useMemo, useState } from "react";
import { getStrengthChecker } from "./strength";

// Password health on the phone, worked out here from the decrypted vault. The rules are in
// @pass1/core and match the web's (apps/web/src/vault/health.ts).

// Scoring is slow next to a frame (a few ms per password), so the list stays responsive by
// handing control back to React Native after this many.
const SCORES_PER_BATCH = 20;

/**
 * Health for every item: reuse at once, strength once zxcvbn's dictionaries have loaded.
 * Input: the entries. Output: item ID to its health.
 * Scores are keyed by item and revision, never by password, and live only in this component's
 * state, so they're gone when the vault locks.
 */
export function useVaultHealth(entries: VaultEntry[]): Map<string, ItemHealth> {
  const [scores, setScores] = useState<Map<string, number>>(new Map());
  const reused = useMemo(() => findReused(entries), [entries]);

  useEffect(() => {
    let cancelled = false;
    const todo = entries.filter((entry) => entry.item && !scores.has(healthScoreKey(entry)));
    if (todo.length === 0) return;
    void (async () => {
      // Waits one turn first, so the vault list shows before the dictionaries are indexed.
      await new Promise((resolve) => setTimeout(resolve));
      if (cancelled) return;
      const check = getStrengthChecker();
      const found = new Map<string, number>();
      for (let index = 0; index < todo.length; index++) {
        if (cancelled) return;
        const { item } = todo[index]!;
        found.set(healthScoreKey(todo[index]!), check(item!.password, [item!.name, item!.username ?? "", item!.url ?? ""]).score);
        if (index % SCORES_PER_BATCH === SCORES_PER_BATCH - 1) await new Promise((resolve) => setTimeout(resolve));
      }
      if (!cancelled) setScores((previous) => new Map([...previous, ...found]));
    })();
    return () => {
      cancelled = true;
    };
    // `scores` is left out on purpose: re-running when it changes would only find nothing to do.
  }, [entries]);

  return useMemo(() => {
    const health = new Map<string, ItemHealth>();
    for (const entry of entries) {
      const score = scores.get(healthScoreKey(entry));
      health.set(entry.id, { strength: score === undefined ? null : strengthFromScore(score), reusedWith: reused.get(entry.id) ?? [] });
    }
    return health;
  }, [entries, scores, reused]);
}
