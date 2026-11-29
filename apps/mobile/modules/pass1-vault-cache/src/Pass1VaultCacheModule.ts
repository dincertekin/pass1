import { NativeModule, requireNativeModule } from "expo";

// The native side of the offline vault (ios/Pass1VaultCacheModule.swift).

declare class Pass1VaultCacheNative extends NativeModule<{}> {
  /** Output: the cache file's text, or null when there is none. */
  read(): Promise<string | null>;
  /** Replaces the cache file, protected while the phone is locked and left out of backups. */
  write(text: string): Promise<void>;
  remove(): Promise<void>;
}

export default requireNativeModule<Pass1VaultCacheNative>("Pass1VaultCache");
