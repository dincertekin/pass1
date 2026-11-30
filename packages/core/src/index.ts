// What every pass1 app shares: no browser, no React, so a phone app can use it too.
export { ApiRequestError, createApiClient, type ApiClient, type ApiClientOptions } from "./api-client";
export { displayName, hostOf, inSection, matchesQuery, safeHref, SECTION_MESSAGES, sortByName, type Section, type VaultEntry } from "./entries";
export { findReused, hasIssue, healthScoreKey, strengthFromScore, type ItemHealth, type Strength } from "./health";
export { ImportFileError, itemsFromBitwardenJson, itemsFromCsv, itemsFromFile } from "./importers/import-file";
export { fetchChangesSince, mergeSyncedEntries, type VaultChanges } from "./sync";
export { TILE_COLORS, tileColor, type TileColor } from "./tiles";
export { COLORS, FONTS, RADII_PX, TILE_COLOR_VALUES, type ThemedColor } from "./design-tokens";
export { EN } from "./i18n/en";
export { createTranslator, placeholdersOf, type Message, type MessageKey, type MessageParams, type Messages, type Translate } from "./i18n/translate";
export { PLAN_FEATURES } from "./plan-features";
export { itemFromForm, type ItemFields } from "./item-form";
export { createStrengthChecker, loadStrengthChecker, MIN_MASTER_PASSWORD_SCORE, type PasswordStrength, type StrengthChecker, type ZxcvbnModules } from "./password-strength";
export { generatorSettingsShape, parseGeneratorSettings, type GeneratorSettings } from "./generator-settings";
export { describeUserAgent, isPhone } from "./user-agent";
export { isLoginForPage } from "./site-match";
export { answersLikePass1 } from "./server-health";
