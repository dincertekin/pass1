// Telling devices apart in the Devices list, on the web and the phone.

import type { Translate } from "./i18n/translate";

/**
 * "Chrome on macOS" from a User-Agent string, for the Devices list. Deliberately simple:
 * it only has to help someone recognize their own devices.
 * Input: a User-Agent (or null) and the app's translator. Output: e.g. "Chrome on macOS".
 */
export function describeUserAgent(ua: string | null, t: Translate): string {
  if (!ua) return t("devices.unknownDevice");

  const browser =
    /Edg\//.test(ua) ? "Edge"
    : /OPR\//.test(ua) ? "Opera"
    : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : t("devices.unknownBrowser");

  const os =
    /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Android/.test(ua) ? "Android"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /Windows/.test(ua) ? "Windows"
    : /Linux/.test(ua) ? "Linux"
    : null;

  return os ? t("devices.browserOnOs", { browser, os }) : browser;
}

/** Phones and tablets get a phone icon in the Devices list. */
export function isPhone(ua: string | null): boolean {
  return !!ua && /iPhone|iPad|iPod|Android|Mobile/.test(ua);
}
