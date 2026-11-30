import { LOCK_ALARM, STORAGE_KEYS } from "./storage-keys";

// The extension's background worker. It only locks: the popup closes whenever it loses focus,
// so locking on time, and when the computer locks, has to happen here.

async function lockNow() {
  await chrome.storage.session.remove([STORAGE_KEYS.vaultKey, STORAGE_KEYS.lockAt]);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== LOCK_ALARM) return;
  void (async () => {
    // Using pass1 again pushes the lock back (session.ts); an alarm from before that does nothing.
    const { [STORAGE_KEYS.lockAt]: lockAt } = await chrome.storage.session.get(STORAGE_KEYS.lockAt);
    if (typeof lockAt !== "number" || Date.now() >= lockAt) await lockNow();
  })();
});

// Locking the computer locks pass1, like the desktop app.
chrome.idle.onStateChanged.addListener((state) => {
  if (state === "locked") void lockNow();
});
