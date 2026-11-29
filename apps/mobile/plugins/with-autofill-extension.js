// Adds pass1's AutoFill extension (apps/mobile/autofill) to the iOS project on `expo prebuild`.
//
// The ios folder is generated, so the extension is too: its files are copied into
// ios/Pass1AutoFill, and a target is added that compiles them with the vendored Argon2, embeds
// the extension in the app, and shares the App Group the offline vault lives in.
// Written by hand on the `xcode` package Expo already uses, instead of adding a dependency.

const { withDangerousMod, withEntitlementsPlist, withXcodeProject } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const TARGET_NAME = "Pass1AutoFill";
// Must match the App Group in modules/pass1-vault-cache and autofill/Extension.
const APP_GROUP = "group.app.pass1.mobile";
const AUTOFILL_ENTITLEMENT = "com.apple.developer.authentication-services.autofill-credential-provider";

const AUTOFILL_DIR = path.join(__dirname, "..", "autofill");
const ARGON2_DIR = path.join(AUTOFILL_DIR, "vendor-argon2");
const ARGON2_SOURCES = ["argon2.c", "core.c", "encoding.c", "ref.c", "thread.c", "blake2/blake2b.c"];

/** The Swift files the extension compiles: its screens and the vault reader (tested with `swift test`). */
function swiftSources() {
  const fromDir = (dir) => fs.readdirSync(path.join(AUTOFILL_DIR, dir)).filter((file) => file.endsWith(".swift"));
  return [...fromDir("Extension"), ...fromDir("Sources/Pass1VaultReader")];
}

/** Copies the extension's files into ios/Pass1AutoFill, replacing an older copy. */
function copyExtensionFiles(iosDir) {
  const targetDir = path.join(iosDir, TARGET_NAME);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  for (const file of fs.readdirSync(path.join(AUTOFILL_DIR, "Extension"))) {
    fs.copyFileSync(path.join(AUTOFILL_DIR, "Extension", file), path.join(targetDir, file));
  }
  for (const file of fs.readdirSync(path.join(AUTOFILL_DIR, "Sources/Pass1VaultReader"))) {
    fs.copyFileSync(path.join(AUTOFILL_DIR, "Sources/Pass1VaultReader", file), path.join(targetDir, file));
  }
  fs.cpSync(path.join(ARGON2_DIR, "include"), path.join(targetDir, "argon2/include"), { recursive: true });
  fs.cpSync(path.join(ARGON2_DIR, "src"), path.join(targetDir, "argon2/src"), { recursive: true });
}

/** Build settings for the extension, matching the app's where they must (versions, deployment target). */
function extensionBuildSettings(config) {
  return {
    INFOPLIST_FILE: `${TARGET_NAME}/Info.plist`,
    CODE_SIGN_ENTITLEMENTS: `${TARGET_NAME}/${TARGET_NAME}.entitlements`,
    PRODUCT_BUNDLE_IDENTIFIER: `"${config.ios.bundleIdentifier}.autofill"`,
    MARKETING_VERSION: config.version,
    CURRENT_PROJECT_VERSION: config.ios.buildNumber ?? "1",
    IPHONEOS_DEPLOYMENT_TARGET: "16.4",
    TARGETED_DEVICE_FAMILY: '"1,2"',
    SWIFT_VERSION: "5.0",
    SWIFT_OBJC_BRIDGING_HEADER: `${TARGET_NAME}/${TARGET_NAME}-Bridging-Header.h`,
    // A list: two quoted paths in one string make a project file Xcode can't read.
    HEADER_SEARCH_PATHS: [`"$(SRCROOT)/${TARGET_NAME}/argon2/include"`, `"$(SRCROOT)/${TARGET_NAME}/argon2/src"`],
    // The app's crypto module builds Argon2 the same way (Pass1Crypto.podspec).
    GCC_PREPROCESSOR_DEFINITIONS: '"ARGON2_NO_THREADS=1"',
    CLANG_ENABLE_MODULES: "YES",
    APPLICATION_EXTENSION_API_ONLY: "YES",
    GENERATE_INFOPLIST_FILE: "NO",
    CODE_SIGN_STYLE: "Automatic",
    SKIP_INSTALL: "YES",
  };
}

function withAutoFillEntitlements(config) {
  return withEntitlementsPlist(config, (mod) => {
    mod.modResults[AUTOFILL_ENTITLEMENT] = true;
    const groups = new Set(mod.modResults["com.apple.security.application-groups"] ?? []);
    groups.add(APP_GROUP);
    mod.modResults["com.apple.security.application-groups"] = [...groups];
    return mod;
  });
}

function withAutoFillFiles(config) {
  return withDangerousMod(config, [
    "ios",
    (mod) => {
      copyExtensionFiles(mod.modRequest.platformProjectRoot);
      return mod;
    },
  ]);
}

function withAutoFillTarget(config) {
  return withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    if (project.pbxTargetByName(TARGET_NAME)) return mod;

    const target = project.addTarget(TARGET_NAME, "app_extension", TARGET_NAME, `${config.ios.bundleIdentifier}.autofill`);
    const sources = [...swiftSources(), ...ARGON2_SOURCES.map((file) => `argon2/src/${file}`)];
    const group = project.addPbxGroup(sources, TARGET_NAME, TARGET_NAME);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    project.addBuildPhase(sources, "PBXSourcesBuildPhase", "Sources", target.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);

    // Xcode shows the embed step under this name; addTarget calls it "Copy Files".
    const copyPhases = project.hash.project.objects.PBXCopyFilesBuildPhase;
    for (const key of Object.keys(copyPhases)) {
      if (copyPhases[key].dstSubfolderSpec === 13) copyPhases[key].name = '"Embed Foundation Extensions"';
    }

    const configurations = project.pbxXCBuildConfigurationSection();
    for (const key of Object.keys(configurations)) {
      const buildSettings = configurations[key].buildSettings;
      if (buildSettings?.PRODUCT_NAME !== `"${TARGET_NAME}"`) continue;
      Object.assign(buildSettings, extensionBuildSettings(config));
      // The app's signing team, when one is set, signs the extension too.
      const team = appSigningTeam(project);
      if (team) buildSettings.DEVELOPMENT_TEAM = team;
    }
    return mod;
  });
}

function appSigningTeam(project) {
  const configurations = project.pbxXCBuildConfigurationSection();
  for (const key of Object.keys(configurations)) {
    const team = configurations[key].buildSettings?.DEVELOPMENT_TEAM;
    if (team) return team;
  }
  return null;
}

module.exports = function withAutoFillExtension(config) {
  return withAutoFillTarget(withAutoFillFiles(withAutoFillEntitlements(config)));
};
