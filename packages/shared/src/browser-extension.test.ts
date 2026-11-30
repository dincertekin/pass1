import { describe, expect, it } from "vitest";
import { isExtensionOrigin } from "./browser-extension";

describe("Recognizing the browser extension's requests", () => {
  it("knows extension origins in Chrome, Firefox and Safari", () => {
    expect(isExtensionOrigin("chrome-extension://abcdefghijklmnopabcdefghijklmnop")).toBe(true);
    expect(isExtensionOrigin("moz-extension://1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed")).toBe(true);
    expect(isExtensionOrigin("safari-web-extension://1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed")).toBe(true);
  });

  it("doesn't mistake a web page for one", () => {
    expect(isExtensionOrigin("https://chrome-extension.example")).toBe(false);
    expect(isExtensionOrigin("chrome-extension://abc/../evil")).toBe(false);
    expect(isExtensionOrigin("null")).toBe(false);
  });
});
