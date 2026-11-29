import { createStrengthChecker, type StrengthChecker } from "@pass1/core";
import * as core from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import * as en from "@zxcvbn-ts/language-en";

// zxcvbn on the phone, imported directly. The web downloads it on first use instead, but the
// phone already has every byte of its code, and Metro's development server fails to serve those
// dynamic imports ("Requiring unknown module"), so the shared loadStrengthChecker isn't used here.

let checker: StrengthChecker | null = null;

/**
 * The password strength checker, built the first time it's asked for (indexing the dictionaries
 * takes a moment, so not at app start). Output: a function scoring one password from 0 to 4.
 */
export function getStrengthChecker(): StrengthChecker {
  checker ??= createStrengthChecker({ core, common, en });
  return checker;
}
