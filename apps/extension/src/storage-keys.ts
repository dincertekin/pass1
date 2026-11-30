// Names shared by the popup (session.ts) and the background worker (background.ts). In a file of
// their own, so the background worker doesn't load the popup's code.

export const STORAGE_KEYS = {
  server: "server",
  token: "sessionToken",
  account: "account",
  vaultKey: "vaultKey",
  lockAt: "lockAt",
} as const;

export const LOCK_ALARM = "auto-lock";
