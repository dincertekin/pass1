// A copy of the vault key in the iOS Keychain that only Face ID or Touch ID can read, for the
// optional biometric unlock. Off by default; the person turns it on while unlocked.
//
// The item's access control is .biometryCurrentSet: the Secure Enclave releases it only after a
// biometric match, and adding a new face or fingerprint makes it unreadable, so the master
// password is needed again. Accessible only when a passcode is set, and never moved to another
// device. The key bytes go from native memory to the Keychain and back, never through JavaScript.

import Foundation
import LocalAuthentication
import Security

enum BiometricVault {
  private static let service = "pass1.biometric-unlock"
  private static let account = "vault-key"

  /** "faceID", "touchID" or "opticID" when the device can use biometrics now, otherwise nil. */
  static func availableKind() -> String? {
    let context = LAContext()
    guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return nil }
    switch context.biometryType {
    case .faceID: return "faceID"
    case .touchID: return "touchID"
    case .opticID: return "opticID"
    default: return nil
    }
  }

  /** Stores the vault key behind biometrics, replacing any earlier copy. */
  static func store(_ key: Data) throws {
    delete()
    var error: Unmanaged<CFError>?
    guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, &error) else {
      throw CryptoFailure("couldn't create the Keychain access rule")
    }
    let item: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecValueData as String: key,
      kSecAttrAccessControl as String: access,
    ]
    let status = SecItemAdd(item as CFDictionary, nil)
    guard status == errSecSuccess else { throw CryptoFailure("Keychain error \(status)") }
  }

  /**
   * Asks for Face ID or Touch ID and returns the vault key.
   * Output: the key; nil when there's none or it was invalidated (biometrics changed).
   * Throws when the person cancels, so the screen can simply stay on the password.
   */
  static func read(prompt: String) throws -> Data? {
    let context = LAContext()
    context.localizedReason = prompt
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
      kSecUseAuthenticationContext as String: context,
    ]
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    switch status {
    case errSecSuccess: return result as? Data
    case errSecUserCanceled: throw CryptoFailure("biometric unlock cancelled")
    case errSecItemNotFound: return nil
    default:
      // Anything else (an invalidated item after a biometric change, too many failed matches):
      // the copy can't be used again, so it's removed and the master password takes over.
      delete()
      return nil
    }
  }

  /** True when a copy exists, without showing a prompt. */
  static func exists() -> Bool {
    let context = LAContext()
    context.interactionNotAllowed = true
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecUseAuthenticationContext as String: context,
    ]
    let status = SecItemCopyMatching(query as CFDictionary, nil)
    // With interaction off, a protected item that exists answers "interaction not allowed".
    return status == errSecSuccess || status == errSecInteractionNotAllowed
  }

  static func delete() {
    let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    SecItemDelete(query as CFDictionary)
  }
}
