import Pass1VaultCache from "../../modules/pass1-vault-cache/src/Pass1VaultCacheModule";
import type { CacheStore } from "./vault-cache";

// The app's CacheStore: one file written by the native module, protected by iOS file
// protection and left out of backups (modules/pass1-vault-cache).

export const protectedFileCacheStore: CacheStore = {
  read: () => Pass1VaultCache.read(),
  write: (text) => (text === null ? Pass1VaultCache.remove() : Pass1VaultCache.write(text)),
};
