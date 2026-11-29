import { createGenerator } from "@pass1/crypto/generator";
import { nativeCryptoProvider } from "./native-provider";

// The password generator on the phone's own random source (SecRandomCopyBytes, through the
// native module), because React Native has no crypto.getRandomValues.

export const generator = createGenerator(nativeCryptoProvider.randomBytes);
