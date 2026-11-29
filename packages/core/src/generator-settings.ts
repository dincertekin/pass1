import { DEFAULT_PASSPHRASE_OPTIONS, DEFAULT_PASSWORD_OPTIONS, PASSPHRASE_SEPARATORS, PASSPHRASE_WORDS, PASSWORD_LENGTH } from "@pass1/crypto";
import { z } from "zod";

// What the password generator remembers between uses, on every app. Each app stores it its own
// way (localStorage on the web, the Keychain on the phone) and checks it with these rules when
// reading it back: a broken or hand-edited value falls back to the default.

export const generatorSettingsShape = {
  generatorKind: z.enum(["password", "passphrase"]).catch("password"),
  passwordOptions: z
    .object({
      length: z.int().min(PASSWORD_LENGTH.min).max(PASSWORD_LENGTH.max),
      lowercase: z.boolean(),
      uppercase: z.boolean(),
      digits: z.boolean(),
      symbols: z.boolean(),
      avoidAmbiguous: z.boolean(),
    })
    .catch(DEFAULT_PASSWORD_OPTIONS),
  passphraseOptions: z
    .object({
      words: z.int().min(PASSPHRASE_WORDS.min).max(PASSPHRASE_WORDS.max),
      separator: z.enum(PASSPHRASE_SEPARATORS),
      capitalize: z.boolean(),
      includeNumber: z.boolean(),
    })
    .catch(DEFAULT_PASSPHRASE_OPTIONS),
};

const generatorSettingsSchema = z.object(generatorSettingsShape);

export type GeneratorSettings = z.infer<typeof generatorSettingsSchema>;

/**
 * Reads stored generator settings.
 * Input: whatever was stored (parsed JSON, or undefined). Output: valid settings, each part
 * that's missing or broken replaced by its default.
 */
export function parseGeneratorSettings(stored: unknown): GeneratorSettings {
  const result = generatorSettingsSchema.safeParse(stored);
  return result.success ? result.data : generatorSettingsSchema.parse({});
}
