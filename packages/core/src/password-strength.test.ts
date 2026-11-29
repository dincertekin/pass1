import { describe, expect, it } from "vitest";
import { createStrengthChecker, loadStrengthChecker, MIN_MASTER_PASSWORD_SCORE } from "./password-strength";
import * as core from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import * as en from "@zxcvbn-ts/language-en";

describe("Checking how strong a password is", () => {
  const check = createStrengthChecker({ core, common, en });

  it("calls a common password weak, and a long passphrase strong enough for a master password", () => {
    expect(check("password1").score).toBe(0);
    expect(check("orbit lantern quiet harbor 47").score).toBeGreaterThanOrEqual(MIN_MASTER_PASSWORD_SCORE);
  });

  it("counts the person's own details as easy to guess", () => {
    const passphrase = "orbit lantern quiet harbor 47";
    expect(check(passphrase, [passphrase]).score).toBeLessThan(MIN_MASTER_PASSWORD_SCORE);
  });

  it("gives the same answers when the web loads zxcvbn on first use", async () => {
    const loaded = await loadStrengthChecker();
    expect(loaded("password1")).toEqual(check("password1"));
  });
});
