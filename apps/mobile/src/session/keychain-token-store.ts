import * as SecureStore from "expo-secure-store";
import type { TokenStore } from "./session";

// The session token in the iOS Keychain: readable only while the phone is unlocked, and never
// copied to another device by a backup restore.
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: "pass1.session",
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const TOKEN_KEY = "session-token";

export const keychainTokenStore: TokenStore = {
  read: () => SecureStore.getItemAsync(TOKEN_KEY, OPTIONS),
  write: (token) => (token === null ? SecureStore.deleteItemAsync(TOKEN_KEY, OPTIONS) : SecureStore.setItemAsync(TOKEN_KEY, token, OPTIONS)),
};
