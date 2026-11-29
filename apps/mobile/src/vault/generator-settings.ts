import { parseGeneratorSettings, type GeneratorSettings } from "@pass1/core";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";

// The generator remembers what was used last, like on the web. These settings aren't secret;
// the Keychain is simply the one small store the app already has. Read back through the shared
// rules (@pass1/core), so a broken value falls back to the defaults.

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: "pass1.settings",
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const SETTINGS_KEY = "generator";

let current: GeneratorSettings | null = null;

async function readStored(): Promise<GeneratorSettings> {
  try {
    const text = await SecureStore.getItemAsync(SETTINGS_KEY, OPTIONS);
    return parseGeneratorSettings(text === null ? undefined : JSON.parse(text));
  } catch {
    return parseGeneratorSettings(undefined);
  }
}

/**
 * The generator's settings and a way to change them. Output: [settings, update]; settings is
 * null for the moment it takes to read them. Changes are saved at once.
 */
export function useGeneratorSettings(): [GeneratorSettings | null, (change: Partial<GeneratorSettings>) => void] {
  const [settings, setSettings] = useState(current);

  useEffect(() => {
    if (current) return;
    void readStored().then((stored) => {
      current = stored;
      setSettings(stored);
    });
  }, []);

  function update(change: Partial<GeneratorSettings>) {
    if (!settings) return;
    const next = { ...settings, ...change };
    current = next;
    setSettings(next);
    void SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(next), OPTIONS);
  }

  return [settings, update];
}
