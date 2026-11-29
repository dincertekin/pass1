// Copies a password to the clipboard the way a password manager should on iOS:
// - local only: never sent to the person's Mac or iPad through Universal Clipboard;
// - with an expiry iOS enforces itself, so it disappears even if pass1 is closed first.
// expo-clipboard offers neither, so pass1 has this small module instead.
//
// pass1 never reads the clipboard (iOS would ask the person for paste permission). Whether it
// may clear it is decided by iOS's change counter: if anything was copied since, it's left alone.

import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

public class Pass1ClipboardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Pass1Clipboard")

    // Output: the clipboard's change count after copying, for clearIfUnchanged.
    AsyncFunction("copySecret") { (text: String, expiresInSeconds: Double) -> Int in
      let pasteboard = UIPasteboard.general
      pasteboard.setItems(
        [[UTType.utf8PlainText.identifier: text]],
        options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(expiresInSeconds)]
      )
      return pasteboard.changeCount
    }.runOnQueue(.main)

    // Clears the clipboard only if nothing was copied since pass1's copy. Output: whether it cleared.
    AsyncFunction("clearIfUnchanged") { (changeCount: Int) -> Bool in
      let pasteboard = UIPasteboard.general
      guard pasteboard.changeCount == changeCount else { return false }
      pasteboard.items = []
      return true
    }.runOnQueue(.main)
  }
}
