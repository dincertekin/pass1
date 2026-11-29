import { ApiRequestError } from "@pass1/core";
import { isWrongPassword } from "./session/session";
import { t } from "./i18n";

/** Input: anything thrown. Output: a sentence for the person, in their language. */
export function errorMessage(error: unknown): string {
  if (isWrongPassword(error)) return t("common.wrongMasterPassword");
  // Failures the app noticed itself have a message key; the server's own explanations are text.
  if (error instanceof ApiRequestError) return error.messageKey ? t(error.messageKey) : error.message;
  return t("common.somethingWentWrong");
}
