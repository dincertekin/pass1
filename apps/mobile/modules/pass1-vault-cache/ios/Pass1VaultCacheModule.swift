import ExpoModulesCore
import Foundation

// One file holding the encrypted vault, for opening pass1 offline (src/session/vault-cache.ts).
//
// Its contents are already encrypted, and the file gets two more protections on top:
// - Complete file protection: iOS encrypts it with a key that only exists while the phone is
//   unlocked. pass1 locks whenever it leaves the screen, so it never needs to read it otherwise.
// - Left out of iCloud and computer backups, like the Keychain items marked ThisDeviceOnly.
//   A restored phone syncs the vault again instead.

private let folderName = "pass1"
private let fileName = "vault-cache.json"

public class Pass1VaultCacheModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Pass1VaultCache")

    AsyncFunction("read") { () throws -> String? in
      let file = try cacheFile()
      guard FileManager.default.fileExists(atPath: file.path) else { return nil }
      return try String(contentsOf: file, encoding: .utf8)
    }

    AsyncFunction("write") { (text: String) throws in
      try Data(text.utf8).write(to: try cacheFile(), options: [.atomic, .completeFileProtection])
    }

    AsyncFunction("remove") { () throws in
      let file = try cacheFile()
      if FileManager.default.fileExists(atPath: file.path) {
        try FileManager.default.removeItem(at: file)
      }
    }
  }
}

/// Application Support/pass1/vault-cache.json, creating the folder the first time.
private func cacheFile() throws -> URL {
  let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
  var folder = support.appendingPathComponent(folderName, isDirectory: true)
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  // Set on the folder, not the file: an atomic write replaces the file, and the replacement
  // wouldn't carry the flag. Everything inside an excluded folder stays out of backups.
  var values = URLResourceValues()
  values.isExcludedFromBackup = true
  try folder.setResourceValues(values)
  return folder.appendingPathComponent(fileName)
}
