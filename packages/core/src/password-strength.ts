// zxcvbn estimates how many guesses a password would take, using dictionaries of common
// passwords, names and words. The dictionaries are large, so they load only when first needed
// (registration, changing the master password, password health). Shared by every app.

export interface PasswordStrength {
  /** 0 (trivial) to 4 (very strong). */
  score: 0 | 1 | 2 | 3 | 4;
  warning: string | null;
}

/** Master passwords must score at least this. 3 means "safely unguessable" in zxcvbn's terms. */
export const MIN_MASTER_PASSWORD_SCORE = 3;

/** zxcvbn's three packages. Passed in, so each app decides how they load (see loadStrengthChecker). */
export interface ZxcvbnModules {
  core: typeof import("@zxcvbn-ts/core");
  common: typeof import("@zxcvbn-ts/language-common");
  en: typeof import("@zxcvbn-ts/language-en");
}

export type StrengthChecker = (password: string, userInputs?: string[]) => PasswordStrength;

/**
 * Builds the checker from zxcvbn's packages. Building it takes a moment (the dictionaries are
 * indexed), so do it once and keep it.
 * Input: the packages. Output: a function scoring one password, e.g. "password1" scores 0.
 *
 * Always use this, never zxcvbn's own check(): zxcvbn keeps the last password it checked on its
 * (long-lived) checker object, so the master password from the register screen would stay in
 * memory after the vault locks. This checks an empty string straight after every real check, so
 * nothing is left behind. The heap test in apps/e2e/tests/security.spec.ts catches it if that
 * ever stops working.
 */
export function createStrengthChecker({ core, common, en }: ZxcvbnModules): StrengthChecker {
  const zxcvbn = new core.ZxcvbnFactory({
    dictionary: { ...common.dictionary, ...en.dictionary },
    graphs: common.adjacencyGraphs,
    translations: en.translations,
  });
  return (password, userInputs = []) => {
    const result = zxcvbn.check(password, userInputs);
    zxcvbn.check("");
    return { score: result.score, warning: result.feedback.warning };
  };
}

let checker: Promise<StrengthChecker> | null = null;

/**
 * For the web: downloads the dictionaries the first time they're needed, then builds the checker
 * once. The phone app imports them directly instead (apps/mobile/src/vault/strength.ts), because
 * its code is already on the device and Metro's development server can't serve these imports.
 */
export function loadStrengthChecker(): Promise<StrengthChecker> {
  checker ??= Promise.all([import("@zxcvbn-ts/core"), import("@zxcvbn-ts/language-common"), import("@zxcvbn-ts/language-en")]).then(
    ([core, common, en]) => createStrengthChecker({ core, common, en }),
  );
  return checker;
}
