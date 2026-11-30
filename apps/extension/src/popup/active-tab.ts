import { isLoginForPage } from "@pass1/core";
import type { VaultItem } from "@pass1/crypto";
import { fillLoginForm, type FillResult } from "../fill-page";

// The page the person was on when they opened pass1, and filling it. Clicking the toolbar
// button grants access to that one tab (the activeTab permission), and nothing else.

export const FILL_REFUSAL = { NOT_THIS_SITE: "notThisSite", NOT_HTTPS: "notHttps", NO_TAB: "noTab" } as const;
export type FillRefusal = (typeof FILL_REFUSAL)[keyof typeof FILL_REFUSAL];

export interface ActivePage {
  tabId: number;
  url: URL;
}

/** Output: the active tab's page, or null for a browser page (settings, a new tab) pass1 can't fill. */
export async function readActivePage(): Promise<ActivePage | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url) return null;
  try {
    return { tabId: tab.id, url: new URL(tab.url) };
  } catch {
    return null;
  }
}

/** Plain http only for this computer during development, like the server's address. */
function isSafeToFill(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost");
}

/** Why a login can't be filled into this page, or null when it can. Only its own website gets it. */
export function fillRefusal(page: ActivePage | null, item: VaultItem): FillRefusal | null {
  if (!page) return FILL_REFUSAL.NO_TAB;
  if (!isSafeToFill(page.url)) return FILL_REFUSAL.NOT_HTTPS;
  return isLoginForPage(item.url, page.url.href) ? null : FILL_REFUSAL.NOT_THIS_SITE;
}

/** Fills the login into the page's top frame. Input: a page and an item fillRefusal allowed. */
export async function fillActivePage(page: ActivePage, item: VaultItem): Promise<FillResult> {
  const expectedHost = page.url.hostname.toLowerCase().replace(/^www\./, "");
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: page.tabId },
    func: fillLoginForm,
    args: [item.username ?? "", item.password, page.url.protocol, expectedHost],
  });
  return injection?.result ?? "pageChanged";
}
