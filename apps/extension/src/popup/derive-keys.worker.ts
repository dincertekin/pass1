import { deriveKeys } from "@pass1/crypto";
import type { DeriveRequest, DeriveResponse } from "./derive-keys";

// Runs Argon2id off the popup's main thread (see derive-keys.ts).
self.onmessage = async (event: MessageEvent<DeriveRequest>) => {
  const { password, salt, params } = event.data;
  let response: DeriveResponse;
  try {
    // CryptoKey objects can be sent between threads, even non-extractable ones.
    response = { ok: true, keys: await deriveKeys(password, salt, params) };
  } catch (error) {
    response = { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
