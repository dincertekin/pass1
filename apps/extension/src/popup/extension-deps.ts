import { createApiClient, describeUserAgent } from "@pass1/core";
import { createVaultCrypto, webCryptoProvider } from "@pass1/crypto";
import type { ExtensionDeps, Store } from "../session";
import { LOCK_ALARM } from "../storage-keys";
import { deriveKeysInWorker } from "./derive-keys";
import { t } from "./i18n";

// The session's real dependencies in the browser: chrome.storage, the API, Web Crypto.

function storeFor(area: chrome.storage.StorageArea): Store {
  return {
    get: async (key) => (await area.get(key))[key],
    set: (key, value) => area.set({ [key]: value }),
    remove: (keys) => area.remove(keys),
  };
}

// Never the web's cookie: the server refuses the extension's requests when they carry it.
const fetchWithoutCookies: typeof fetch = (input, init) => fetch(input, { ...init, credentials: "omit" });

export const extensionDeps: ExtensionDeps = {
  local: storeFor(chrome.storage.local),
  session: storeFor(chrome.storage.session),
  createApi: (serverUrl, token) =>
    createApiClient({
      baseUrl: `${serverUrl}/api`,
      fetch: fetchWithoutCookies,
      getSessionToken: () => token,
      client: { platform: "extension", version: chrome.runtime.getManifest().version },
    }),
  vault: createVaultCrypto(webCryptoProvider),
  deriveKeys: deriveKeysInWorker,
  scheduleLock: (atMs) => chrome.alarms.create(LOCK_ALARM, { when: atMs }),
  now: () => Date.now(),
  deviceName: t("extension.deviceName", { browser: describeUserAgent(navigator.userAgent, t) }),
};
