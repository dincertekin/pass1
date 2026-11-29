import Foundation

// The offline copy of the vault that the app writes (apps/mobile/src/session/vault-cache.ts and
// modules/pass1-vault-cache). The extension only reads it. Everything secret in it is encrypted.

public struct EncryptedBlob: Codable, Sendable, Equatable {
  public let v: Int
  public let iv: String
  public let ciphertext: String
}

public struct KdfParams: Codable, Sendable {
  public let memoryKiB: Int
  public let iterations: Int
  public let parallelism: Int
}

public struct VaultFile: Decodable, Sendable {
  public struct User: Decodable, Sendable {
    public let id: String
    public let email: String
  }
  public struct Account: Decodable, Sendable {
    public let user: User
    public let kdfSalt: String
    public let kdfParams: KdfParams
    public let wrappedVaultKey: EncryptedBlob
  }
  public struct Row: Decodable, Sendable {
    public let id: String
    public let data: EncryptedBlob
    public let deletedAt: Double?
  }
  /** A change made on the phone that hasn't reached the server yet (offline-queue.ts). */
  public struct PendingChange: Decodable, Sendable {
    public let kind: String
    public let id: String
    public let data: EncryptedBlob?
    public let savedAt: Double
  }

  public let format: Int
  public let account: Account
  public let rows: [Row]
  public let pending: [PendingChange]?

  // Must match CACHE_FORMAT in vault-cache.ts.
  static let supportedFormat = 1

  /**
   * Reads the file's contents. Input: the JSON the app wrote. Output: the vault file.
   * Throws for another format or anything malformed: a file the extension doesn't understand
   * is never half-read.
   */
  public static func parse(_ data: Data) throws -> VaultFile {
    let file = try JSONDecoder().decode(VaultFile.self, from: data)
    guard file.format == supportedFormat else { throw VaultReaderError.unsupportedFile }
    return file
  }

  /** The rows as the app shows them: the server's, with the waiting changes on top (like withPendingChanges). */
  func rowsWithPendingChanges() -> [Row] {
    var order = rows.map(\.id)
    var byId = Dictionary(rows.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
    for change in pending ?? [] {
      let existing = byId[change.id]
      switch change.kind {
      case "save":
        guard let data = change.data else { continue }
        if existing == nil { order.append(change.id) }
        byId[change.id] = Row(id: change.id, data: data, deletedAt: existing?.deletedAt)
      case "trash", "restore":
        guard let existing else { continue }
        byId[change.id] = Row(id: existing.id, data: existing.data, deletedAt: change.kind == "trash" ? change.savedAt : nil)
      default:
        continue
      }
    }
    return order.compactMap { byId[$0] }
  }
}

public enum VaultReaderError: Error, Equatable {
  /** Written by an app version this extension doesn't know. */
  case unsupportedFile
  /** The master password didn't open the vault key. */
  case wrongPassword
  /** Settings outside what pass1 ever uses, so a tampered file can't ask for gigabytes of memory. */
  case unsafeSettings
}
