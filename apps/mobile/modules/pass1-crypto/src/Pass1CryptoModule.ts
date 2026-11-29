import { NativeModule, requireNativeModule } from "expo";

// The native side of pass1's crypto on the phone (ios/Pass1CryptoModule.swift). Keys are
// handles like "key-3": the key bytes never leave native memory.

declare class Pass1CryptoNative extends NativeModule<{}> {
  argon2id(password: Uint8Array, salt: Uint8Array, memoryKiB: number, iterations: number, parallelism: number): Promise<Uint8Array>;
  hkdfAesKey(keyMaterial: Uint8Array, info: string): Promise<string>;
  hkdfBytes(keyMaterial: Uint8Array, info: string, length: number): Promise<Uint8Array>;
  importAesKey(raw: Uint8Array): Promise<string>;
  aesGcmEncrypt(key: string, iv: Uint8Array, plaintext: Uint8Array, associatedData: Uint8Array): Promise<Uint8Array>;
  aesGcmDecrypt(key: string, iv: Uint8Array, ciphertext: Uint8Array, associatedData: Uint8Array): Promise<Uint8Array>;
  randomBytes(length: number): Uint8Array;
  randomUUID(): string;
  /** Drops every key, for locking the vault. Their handles stop working. */
  forgetKeys(): void;
  /** "faceID", "touchID" or "opticID" when biometrics can be used now, otherwise null. */
  biometricKind(): "faceID" | "touchID" | "opticID" | null;
  /** True when biometric unlock is turned on (a protected copy of the vault key exists). */
  hasBiometricUnlock(): boolean;
  /** Stores a copy of this vault key that only Face ID or Touch ID can read. */
  enableBiometricUnlock(vaultKey: string): Promise<void>;
  /** Asks for Face ID or Touch ID. Output: a vault key handle, or null when the copy is gone. Rejects when cancelled. */
  unlockWithBiometrics(prompt: string): Promise<string | null>;
  disableBiometricUnlock(): void;
}

export default requireNativeModule<Pass1CryptoNative>("Pass1Crypto");
