import Foundation

// Where the app keeps its offline vault: the same place as
// modules/pass1-vault-cache/ios/Pass1VaultCacheModule.swift, in the App Group both can read.

enum VaultFileLocation {
  static let appGroup = "group.app.pass1.mobile"

  /** Output: the vault file's contents, or nil when the app hasn't saved one yet (or the App Group is missing). */
  static func read() -> Data? {
    guard let group = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else { return nil }
    return try? Data(contentsOf: group.appendingPathComponent("Library/Application Support/pass1/vault-cache.json"))
  }
}
