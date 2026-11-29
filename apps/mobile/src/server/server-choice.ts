import { parseServerAddress } from "@pass1/shared";
import * as SecureStore from "expo-secure-store";

// Which pass1 server this phone uses. Chosen on the server screen and kept in the Keychain;
// until then, the one the app was built for (config.ts). Changing it is only offered while
// logged out, so a session, its offline copy and Face ID never move between servers.

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: "pass1.settings",
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const SERVER_KEY = "server";

/** Output: the server chosen on this phone, e.g. "https://pass1.example.com", or null. */
export async function readChosenServer(): Promise<string | null> {
  const stored = await SecureStore.getItemAsync(SERVER_KEY, OPTIONS);
  if (stored === null) return null;
  // Checked again on the way out, so a damaged value can never send the token over plain HTTP.
  const parsed = parseServerAddress(stored);
  return "url" in parsed ? parsed.url : null;
}

/** Remembers the server for the next start. Input: an address already checked by parseServerAddress. */
export function saveChosenServer(url: string): Promise<void> {
  return SecureStore.setItemAsync(SERVER_KEY, url, OPTIONS);
}
