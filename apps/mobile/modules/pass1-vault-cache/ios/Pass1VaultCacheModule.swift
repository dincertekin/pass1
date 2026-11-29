import ExpoModulesCore
import Foundation

// One file holding the encrypted vault, for opening pass1 offline (src/session/vault-cache.ts).
//
// Its contents are already encrypted, and the file gets two more protections on top:
// - Complete file protection: iOS encrypts it with a key that only exists while the phone is
//   unlocked. pass1 locks whenever it leaves the screen, so it never needs to read it otherwise.
// - Left out of iCloud and computer backups, like the Keychain items marked ThisDeviceOnly.
//   A restored phone syncs the vault again instead.
//
// It lives in the App Group folder that the AutoFill extension can read too
// (autofill/Extension/VaultFileLocation.swift must name the same place).

private let appGroup = "group.app.pass1.mobile"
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

/// Library/Application Support/pass1/vault-cache.json in the App Group folder, creating the
/// folder the first time. Without the App Group (a build without the AutoFill extension), the
/// app's own Application Support folder.
private func cacheFile() throws -> URL {
  let fileManager = FileManager.default
  let ownSupport = try fileManager.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
  let ownFolder = ownSupport.appendingPathComponent(folderName, isDirectory: true)
  guard let group = fileManager.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else {
    return try prepare(folder: ownFolder)
  }
  let groupFolder = group.appendingPathComponent("Library/Application Support/\(folderName)", isDirectory: true)
  let file = try prepare(folder: groupFolder)
  // Versions before AutoFill kept the file in the app's own folder: move it over once.
  let oldFile = ownFolder.appendingPathComponent(fileName)
  if fileManager.fileExists(atPath: oldFile.path), !fileManager.fileExists(atPath: file.path) {
    try fileManager.moveItem(at: oldFile, to: file)
  }
  return file
}

/// Creates the folder, keeps it out of backups, and returns the cache file's place in it.
private func prepare(folder: URL) throws -> URL {
  var folder = folder
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  // Set on the folder, not the file: an atomic write replaces the file, and the replacement
  // wouldn't carry the flag. Everything inside an excluded folder stays out of backups.
  var values = URLResourceValues()
  values.isExcludedFromBackup = true
  try folder.setResourceValues(values)
  return folder.appendingPathComponent(fileName)
}
