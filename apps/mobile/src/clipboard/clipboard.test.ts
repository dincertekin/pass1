import { beforeEach, describe, expect, it } from "vitest";
import { CLIPBOARD_CLEAR_SECONDS, createClipboard, type ClipboardTimers, type NativeClipboard } from "./clipboard";

// A fake clipboard with iOS's change counter, and timers the test moves forward by hand.
function setup() {
  const board = { text: "", changeCount: 0 };
  const native: NativeClipboard = {
    copySecret: async (text) => ((board.text = text), ++board.changeCount),
    clearIfUnchanged: async (count) => {
      if (count !== board.changeCount) return false;
      board.text = "";
      board.changeCount++;
      return true;
    },
  };
  let clock = 0;
  const pending: { at: number; run: () => void }[] = [];
  const timers: ClipboardTimers = {
    now: () => clock,
    schedule: (run, delayMs) => {
      const timer = { at: clock + delayMs, run };
      pending.push(timer);
      return timer;
    },
    cancel: (timer) => void pending.splice(pending.indexOf(timer as (typeof pending)[number]), 1),
  };
  const advance = async (ms: number) => {
    clock += ms;
    for (const timer of pending.filter((t) => t.at <= clock)) {
      pending.splice(pending.indexOf(timer), 1);
      timer.run();
    }
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { board, clipboard: createClipboard(native, timers), advance, copyElsewhere: (text: string) => ((board.text = text), board.changeCount++) };
}

let s: ReturnType<typeof setup>;
beforeEach(() => void (s = setup()));

describe("Copying a password on the phone", () => {
  it("clears it after the delay", async () => {
    await s.clipboard.copy("gh-secret-111", "Password");
    expect(s.board.text).toBe("gh-secret-111");
    expect(s.clipboard.getState()).toMatchObject({ status: "counting", label: "Password" });
    await s.advance(CLIPBOARD_CLEAR_SECONDS * 1000);
    expect(s.board.text).toBe("");
    expect(s.clipboard.getState()).toEqual({ status: "cleared" });
  });

  it("leaves something the person copied afterwards alone", async () => {
    await s.clipboard.copy("gh-secret-111", "Password");
    s.copyElsewhere("a note from another app");
    await s.advance(CLIPBOARD_CLEAR_SECONDS * 1000);
    expect(s.board.text).toBe("a note from another app");
  });

  it("restarts the delay for a newer copy, and clears only that one", async () => {
    await s.clipboard.copy("first", "Password");
    await s.advance(20_000);
    await s.clipboard.copy("second", "Username");
    await s.advance(20_000);
    expect(s.board.text).toBe("second");
    await s.advance(10_000);
    expect(s.board.text).toBe("");
  });

  it("clears right away when asked, for Lock now", async () => {
    await s.clipboard.copy("gh-secret-111", "Password");
    await s.clipboard.clearNow();
    expect(s.board.text).toBe("");
  });
});
