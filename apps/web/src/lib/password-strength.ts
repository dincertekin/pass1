import { loadStrengthChecker, type PasswordStrength } from "@pass1/core";
import { useEffect, useState } from "react";

// The web's React hook over the shared strength checker (packages/core/src/password-strength.ts).

export { MIN_MASTER_PASSWORD_SCORE, loadStrengthChecker, type PasswordStrength, type StrengthChecker } from "@pass1/core";

/** Returns null while the dictionaries are loading or the password is empty. */
export function usePasswordStrength(password: string, userInputs: string[] = []): PasswordStrength | null {
  const [strength, setStrength] = useState<PasswordStrength | null>(null);
  const inputsKey = userInputs.join("\n");

  useEffect(() => {
    if (!password) {
      setStrength(null);
      return;
    }
    let cancelled = false;
    void loadStrengthChecker().then((check) => {
      if (cancelled) return;
      // Words the user is likely to reuse (their email, the app's name) count as easy to guess.
      setStrength(check(password, ["pass1", ...inputsKey.split("\n")]));
    });
    return () => {
      cancelled = true;
    };
  }, [password, inputsKey]);

  return strength;
}
