import CryptoKit
import Foundation

// What the AutoFill list shows: every readable login not in the trash, the ones for the website
// being filled first.

public struct Login: Sendable, Equatable {
  public let id: String
  public let name: String
  public let username: String
  public let password: String
  public let url: String?
}

private struct StoredItem: Decodable {
  let name: String
  let username: String?
  let password: String
  let url: String?
}

public enum VaultReader {
  /**
   * Unlocks the file with the master password and returns its logins, A to Z.
   * Input: the vault file and the master password. Output: the logins. Unreadable items are left out.
   * Throws wrongPassword, or unsafeSettings when Argon2 can't run (too little memory, say).
   */
  public static func logins(in file: VaultFile, masterPassword: String) throws -> [Login] {
    let vaultKey = try VaultCrypto.unlock(password: masterPassword, account: file.account)
    return file.rowsWithPendingChanges()
      .filter { $0.deletedAt == nil }
      .compactMap { row in
        guard let json = try? VaultCrypto.decryptItem(row.data, id: row.id, vaultKey: vaultKey),
              let item = try? JSONDecoder().decode(StoredItem.self, from: json) else { return nil }
        return Login(id: row.id, name: item.name, username: item.username ?? "", password: item.password, url: item.url)
      }
      .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
  }

  /**
   * The logins for the websites iOS says are being filled.
   * Input: the logins and iOS's service identifiers ("https://github.com/login" or "github.com").
   * Output: logins whose website has the same host, or one is a subdomain of the other
   * ("www." ignored). Everything else stays reachable through search, and it's always the
   * person who picks: nothing is filled without a tap.
   */
  public static func matching(_ logins: [Login], services: [String]) -> [Login] {
    let wanted = services.compactMap(host(of:))
    return logins.filter { login in
      guard let itemHost = login.url.flatMap(host(of:)) else { return false }
      return wanted.contains { $0 == itemHost || $0.hasSuffix("." + itemHost) || itemHost.hasSuffix("." + $0) }
    }
  }

  /** "github.com" from "https://www.github.com/login" or "github.com". */
  static func host(of address: String) -> String? {
    let trimmed = address.trimmingCharacters(in: .whitespaces)
    let withScheme = trimmed.contains("://") ? trimmed : "https://" + trimmed
    guard let host = URL(string: withScheme)?.host?.lowercased(), !host.isEmpty else { return nil }
    return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
  }
}
