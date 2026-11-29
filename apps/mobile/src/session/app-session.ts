import { createApiClient } from "@pass1/core";
import { createVaultCrypto } from "@pass1/crypto";
import Pass1Crypto from "../../modules/pass1-crypto/src/Pass1CryptoModule";
import { APP_VERSION, DEVICE_NAME, PLATFORM } from "../config";
import { t } from "../i18n";
import { nativeCryptoProvider } from "../crypto/native-provider";
import { keychainTokenStore } from "./keychain-token-store";
import { protectedFileCacheStore } from "./protected-file-cache-store";
import type { SessionDeps } from "./session";

/**
 * The app's real dependencies for session.ts: the API on `serverUrl`, the native crypto, the
 * Keychain, and the protected file holding the encrypted vault. The token is also kept in memory, because the API client asks for it on every request.
 */
export function createAppSession(serverUrl: string): SessionDeps {
  let token: string | null = null;
  return {
    api: createApiClient({ baseUrl: `${serverUrl}/api`, getSessionToken: () => token, client: { platform: PLATFORM, version: APP_VERSION } }),
    vault: createVaultCrypto(nativeCryptoProvider),
    tokens: keychainTokenStore,
    useToken: (next) => void (token = next),
    forgetKeys: () => Pass1Crypto.forgetKeys(),
    deviceName: DEVICE_NAME,
    cache: protectedFileCacheStore,
    now: () => Date.now(),
    copyName: (name) => t("mobile.copyName", { name }),
    biometrics: {
      kind: () => Pass1Crypto.biometricKind(),
      isOn: () => Pass1Crypto.hasBiometricUnlock(),
      turnOn: (vaultKey) => Pass1Crypto.enableBiometricUnlock(vaultKey),
      unlock: (prompt) => Pass1Crypto.unlockWithBiometrics(prompt),
      turnOff: () => Pass1Crypto.disableBiometricUnlock(),
    },
  };
}
