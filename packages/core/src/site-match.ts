import { hostOf } from "./entries";

// Which saved logins belong to the page being filled. Used by the browser extension; the iOS
// AutoFill extension follows the same rule in Swift (apps/mobile/autofill/Sources/Pass1VaultReader/Logins.swift).
// Hosts match when they're equal or one is a subdomain of the other, "www." ignored. There's no
// list of public suffixes, so an item saved for "github.io" matches every "*.github.io" site;
// filling still takes a click on a named login.

/**
 * Input: an item's website ("github.com", "https://github.com/login") and the page's address.
 * Output: true when the item is for that page.
 */
export function isLoginForPage(itemUrl: string | undefined, pageUrl: string): boolean {
  const itemHost = hostOf(itemUrl);
  const pageHost = hostOf(pageUrl);
  if (!itemHost || !pageHost) return false;
  return itemHost === pageHost || pageHost.endsWith(`.${itemHost}`) || itemHost.endsWith(`.${pageHost}`);
}
