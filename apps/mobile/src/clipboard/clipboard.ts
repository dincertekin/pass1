// Copying a password, and clearing it again. The rules match the web (apps/web/src/lib/clipboard.ts):
// cleared after CLIPBOARD_CLEAR_SECONDS, and right away when "Lock now" is pressed. One difference:
// leaving the app (to paste somewhere else) locks the vault but doesn't clear the clipboard, or
// the paste would fail. iOS's own expiry removes it anyway (modules/pass1-clipboard).

/** The native module's two functions (see modules/pass1-clipboard). */
export interface NativeClipboard {
  copySecret(text: string, expiresInSeconds: number): Promise<number>;
  clearIfUnchanged(changeCount: number): Promise<boolean>;
}

// The web's default (CLIPBOARD_CLEAR_CHOICES in apps/web/src/lib/settings.ts).
export const CLIPBOARD_CLEAR_SECONDS = 30;
const MS_PER_SECOND = 1000;

export type ClipboardState =
  | { status: "idle" }
  | { status: "counting"; label: string; clearsAt: number }
  | { status: "cleared" };

export interface ClipboardTimers {
  now(): number;
  schedule(run: () => void, delayMs: number): unknown;
  cancel(timer: unknown): void;
}

const REAL_TIMERS: ClipboardTimers = {
  now: () => Date.now(),
  schedule: (run, delayMs) => setTimeout(run, delayMs),
  cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/**
 * The clipboard, with clearing on a timer. Input: the native module (a fake in tests) and timers.
 * Output: copy(value, label), clearNow(), and subscribe() for the "Password copied" notice.
 */
export function createClipboard(native: NativeClipboard, timers: ClipboardTimers = REAL_TIMERS) {
  let state: ClipboardState = { status: "idle" };
  let changeCount: number | null = null;
  let timer: unknown = null;
  const listeners = new Set<(state: ClipboardState) => void>();

  function setState(next: ClipboardState) {
    state = next;
    for (const listener of listeners) listener(state);
  }

  async function clearNow() {
    if (timer !== null) timers.cancel(timer);
    timer = null;
    if (changeCount === null) return;
    const count = changeCount;
    changeCount = null;
    // Something copied since then is someone else's, so it stays.
    setState((await native.clearIfUnchanged(count)) ? { status: "cleared" } : { status: "idle" });
  }

  return {
    /** Copies `value`. `label` is what the notice calls it, e.g. "Password". */
    async copy(value: string, label: string) {
      if (timer !== null) timers.cancel(timer);
      changeCount = await native.copySecret(value, CLIPBOARD_CLEAR_SECONDS);
      timer = timers.schedule(() => void clearNow(), CLIPBOARD_CLEAR_SECONDS * MS_PER_SECOND);
      setState({ status: "counting", label, clearsAt: timers.now() + CLIPBOARD_CLEAR_SECONDS * MS_PER_SECOND });
    },
    clearNow,
    getState: () => state,
    subscribe(listener: (state: ClipboardState) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Clipboard = ReturnType<typeof createClipboard>;
