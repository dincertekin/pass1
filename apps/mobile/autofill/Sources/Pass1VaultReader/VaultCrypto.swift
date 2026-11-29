import CryptoKit
import Foundation
#if canImport(CArgon2)
import CArgon2  // In the extension target, argon2.h comes through the bridging header instead.
#endif

// pass1's format v1, read-only: the same steps as packages/crypto (kdf.ts and vault.ts).
//   master password --Argon2id--> master key --HKDF "pass1/v1/encryption"--> encryption key
//   encryption key --AES-GCM, "pass1/v1/vault-key"--> vault key
//   vault key --AES-GCM, "pass1/v1/item/<id>"--> [4-byte length][item JSON][zero padding]

enum VaultCrypto {
  static let encryptionInfo = "pass1/v1/encryption"
  static let vaultKeyAad = "pass1/v1/vault-key"
  static let formatVersion = 1
  static let keyLengthBytes = 32
  static let lengthPrefixBytes = 4
  // The same bounds as the app's crypto module (Pass1CryptoModule.swift).
  static let memoryKiBRange = 8...(1024 * 1024)
  static let iterationsRange = 1...20
  static let parallelismRange = 1...8

  /** Opens the vault key. Input: the master password and the account. Throws wrongPassword when it doesn't open. */
  static func unlock(password: String, account: VaultFile.Account) throws -> SymmetricKey {
    var masterKey = try argon2id(password: password, saltBase64: account.kdfSalt, params: account.kdfParams)
    defer { masterKey.resetBytes(in: 0..<masterKey.count) }
    let encryptionKey = HKDF<SHA256>.deriveKey(
      inputKeyMaterial: SymmetricKey(data: masterKey), salt: Data(), info: Data(encryptionInfo.utf8), outputByteCount: keyLengthBytes
    )
    guard var raw = try? open(account.wrappedVaultKey, key: encryptionKey, aad: vaultKeyAad), raw.count == keyLengthBytes else {
      throw VaultReaderError.wrongPassword
    }
    defer { raw.resetBytes(in: 0..<raw.count) }
    return SymmetricKey(data: raw)
  }

  /** Decrypts one item's JSON. Input: the vault key, the item's ID and its blob. Throws when it doesn't open. */
  static func decryptItem(_ blob: EncryptedBlob, id: String, vaultKey: SymmetricKey) throws -> Data {
    let padded = try open(blob, key: vaultKey, aad: "pass1/v1/item/\(id)")
    guard padded.count >= lengthPrefixBytes else { throw VaultReaderError.unsupportedFile }
    let length = padded.prefix(lengthPrefixBytes).reduce(0) { ($0 << 8) | Int($1) }
    guard lengthPrefixBytes + length <= padded.count else { throw VaultReaderError.unsupportedFile }
    return padded.subdata(in: lengthPrefixBytes..<(lengthPrefixBytes + length))
  }

  static func open(_ blob: EncryptedBlob, key: SymmetricKey, aad: String) throws -> Data {
    guard blob.v == formatVersion, let iv = Data(base64Encoded: blob.iv), let combined = Data(base64Encoded: blob.ciphertext) else {
      throw VaultReaderError.unsupportedFile
    }
    // Web Crypto's layout: ciphertext followed by the 16-byte tag.
    let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: combined.dropLast(16), tag: combined.suffix(16))
    return try AES.GCM.open(box, using: key, authenticating: Data(aad.utf8))
  }

  /** Argon2id with a 32-byte output. NFKC first, like kdf.ts, so the same password gives the same key on every device. */
  static func argon2id(password: String, saltBase64: String, params: KdfParams) throws -> Data {
    guard memoryKiBRange.contains(params.memoryKiB), iterationsRange.contains(params.iterations), parallelismRange.contains(params.parallelism) else {
      throw VaultReaderError.unsafeSettings
    }
    guard let salt = Data(base64Encoded: saltBase64) else { throw VaultReaderError.unsupportedFile }
    var passwordBytes = Data(password.precomposedStringWithCompatibilityMapping.utf8)
    defer { passwordBytes.resetBytes(in: 0..<passwordBytes.count) }
    var output = Data(count: keyLengthBytes)
    let result = output.withUnsafeMutableBytes { out in
      passwordBytes.withUnsafeBytes { pwd in
        salt.withUnsafeBytes { saltBytes in
          argon2id_hash_raw(
            UInt32(params.iterations), UInt32(params.memoryKiB), UInt32(params.parallelism),
            pwd.baseAddress, passwordBytes.count, saltBytes.baseAddress, salt.count, out.baseAddress, keyLengthBytes
          )
        }
      }
    }
    // ARGON2_MEMORY_ALLOCATION_ERROR is the likely one here: an extension gets far less memory than the app.
    guard result == 0 else { throw VaultReaderError.unsafeSettings }
    return output
  }
}
