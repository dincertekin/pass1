import { DEFAULT_PASSWORD_OPTIONS } from "@pass1/crypto";
import { describe, expect, it } from "vitest";
import { parseGeneratorSettings } from "./generator-settings";

describe("Remembering the generator's settings", () => {
  it("gives the defaults when nothing was stored", () => {
    expect(parseGeneratorSettings(undefined)).toMatchObject({ generatorKind: "password", passwordOptions: DEFAULT_PASSWORD_OPTIONS });
  });

  it("keeps what was stored when it's valid", () => {
    const stored = { generatorKind: "passphrase", passphraseOptions: { words: 7, separator: ".", capitalize: true, includeNumber: true } };
    expect(parseGeneratorSettings(stored)).toMatchObject(stored);
  });

  it("replaces a broken part with its default and keeps the rest", () => {
    const settings = parseGeneratorSettings({ generatorKind: "passphrase", passwordOptions: { length: 3 } });
    expect(settings.generatorKind).toBe("passphrase");
    expect(settings.passwordOptions).toEqual(DEFAULT_PASSWORD_OPTIONS);
  });
});
