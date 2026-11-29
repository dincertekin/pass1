// swift-tools-version: 6.0
// The AutoFill extension's vault reader, as a Swift package so it can be tested on a Mac with
// `swift test` (from apps/mobile/autofill). The extension itself compiles the same files; see
// plugins/with-autofill-extension.js.

import PackageDescription

let package = Package(
  name: "Pass1AutoFill",
  platforms: [.iOS(.v16), .macOS(.v13)],
  products: [.library(name: "Pass1VaultReader", targets: ["Pass1VaultReader"])],
  targets: [
    // The same vendored reference Argon2 as the app's crypto module (a link to its folder).
    .target(
      name: "CArgon2",
      path: "vendor-argon2",
      exclude: ["LICENSE", "README.md"],
      sources: ["src"],
      publicHeadersPath: "include",
      cSettings: [.headerSearchPath("src"), .define("ARGON2_NO_THREADS", to: "1")]
    ),
    .target(name: "Pass1VaultReader", dependencies: ["CArgon2"]),
    .testTarget(name: "Pass1VaultReaderTests", dependencies: ["Pass1VaultReader"], resources: [.copy("Fixtures")]),
  ]
)
