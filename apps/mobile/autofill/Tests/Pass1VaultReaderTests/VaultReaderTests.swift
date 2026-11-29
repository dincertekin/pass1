import CryptoKit
import Foundation
import Testing
@testable import Pass1VaultReader

// The AutoFill extension's reader against what the app really writes: a vault file made by the
// TypeScript crypto (make-fixture.mts), and the pinned format v1 vault from
// packages/crypto/src/conformance.ts, so the two implementations can't drift apart.

private let fixturePassword = "fixture master password"

private func fixture() throws -> VaultFile {
  let url = try #require(Bundle.module.url(forResource: "Fixtures/vault-cache", withExtension: "json"))
  return try VaultFile.parse(Data(contentsOf: url))
}

@Suite("Reading the vault in the AutoFill extension")
struct VaultReaderTests {
  @Test("opens the pinned format v1 vault that servers store today")
  func pinnedVault() throws {
    let account = VaultFile.Account(
      user: .init(id: "pinned", email: "pinned@example.com"),
      kdfSalt: "AAECAwQFBgcICQoLDA0ODw==",
      kdfParams: KdfParams(memoryKiB: 1024, iterations: 1, parallelism: 1),
      wrappedVaultKey: EncryptedBlob(v: 1, iv: "19f6En9iVVFOOAEy", ciphertext: "beXCY3eWdlG/h0/FH8Rv5dm3aAaXA77hTKMLt+5PbXUwXdyy6RqNoPM7d2jBZIDI")
    )
    let item = EncryptedBlob(
      v: 1, iv: "oVMSFOiMD6xX53EQ",
      ciphertext: "9h5/6UwklGL8+9ybZ+JpanCIKA9thgxKrxt9tK23bYYCrc7LQJpb95eFAmSEztoomamr8m1GK2kCnPcyvN5hiVB6GFiFgj8Fe6s2ewAjdXVjCedmInyYFT7mmP+djG/KJmGPqa/s/zZYNhdYJUDFEaWtLniciD9D4HuUhL52OtcC3K8Pevp88nNRqBAZLt8tpCEawn9wjqf/mZHcwQ8xSFXdLkQ0dP/rdoqkRc3qW2BPQzQzer3+WxAqRNT+L3shpC1ffTojCxZnbGdqFHHvgVwTLKEZCCo+5J5As2VYsiirNtF3lp1dO/A932XONtwhq8QEdD14FXpW7WO2scdcLjvFHdFEVdnawDn/n/OlnHo="
    )
    let vaultKey = try VaultCrypto.unlock(password: "pass1-test-vector", account: account)
    let json = try VaultCrypto.decryptItem(item, id: "00000000-0000-4000-8000-000000000001", vaultKey: vaultKey)
    #expect(String(decoding: json, as: UTF8.self) == #"{"name":"Pinned","password":"v1-format"}"#)
  }

  @Test("lists readable logins A to Z, with changes made offline, and leaves out the trash and tampered items")
  func logins() throws {
    let logins = try VaultReader.logins(in: fixture(), masterPassword: fixturePassword)
    #expect(logins.map(\.name) == ["GitHub", "Mail"])
    #expect(logins.first { $0.name == "Mail" }?.password == "mail-pass")
  }

  @Test("refuses a wrong master password")
  func wrongPassword() throws {
    #expect(throws: VaultReaderError.wrongPassword) { try VaultReader.logins(in: fixture(), masterPassword: "not it") }
  }

  @Test("refuses Argon2 settings pass1 never uses, so a tampered file can't ask for huge memory")
  func unsafeSettings() throws {
    #expect(throws: VaultReaderError.unsafeSettings) {
      try VaultCrypto.argon2id(password: "x", saltBase64: "AAECAwQFBgcICQoLDA0ODw==", params: KdfParams(memoryKiB: 4 * 1024 * 1024, iterations: 3, parallelism: 1))
    }
  }

  @Test("suggests the logins for the website being filled, subdomains included")
  func matching() throws {
    let logins = try VaultReader.logins(in: fixture(), masterPassword: fixturePassword)
    #expect(VaultReader.matching(logins, services: ["https://github.com/session"]).map(\.name) == ["GitHub"])
    #expect(VaultReader.matching(logins, services: ["accounts.mail.example"]).map(\.name) == ["Mail"])
    #expect(VaultReader.matching(logins, services: ["github.com.evil.example"]).isEmpty)
  }
}
