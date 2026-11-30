import { ApiRequestError } from "@pass1/core";
import { DecryptionError } from "@pass1/crypto";
import { t } from "./i18n";

/** Input: anything thrown. Output: a sentence for the person, in their language. */
export function errorMessage(error: unknown): string {
  if (error instanceof DecryptionError) return t("common.wrongMasterPassword");
  // Failures the extension noticed itself have a message key; the server's own explanations are text.
  if (error instanceof ApiRequestError) return error.messageKey ? t(error.messageKey) : error.message;
  return t("common.somethingWentWrong");
}
