import { NativeModule, requireNativeModule } from "expo";

// The native side of copying on the phone (ios/Pass1ClipboardModule.swift).

declare class Pass1ClipboardNative extends NativeModule<{}> {
  /** Copies for this device only, gone after `expiresInSeconds`. Output: the clipboard's change count. */
  copySecret(text: string, expiresInSeconds: number): Promise<number>;
  /** Clears the clipboard unless something else was copied since. Output: whether it cleared. */
  clearIfUnchanged(changeCount: number): Promise<boolean>;
}

export default requireNativeModule<Pass1ClipboardNative>("Pass1Clipboard");
