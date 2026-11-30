import { describe, expect, it } from "vitest";
import { isLoginForPage } from "./site-match";

describe("Matching saved logins to the page being filled", () => {
  it("matches the same site, with or without www and whatever the path", () => {
    expect(isLoginForPage("github.com", "https://github.com/session")).toBe(true);
    expect(isLoginForPage("https://www.github.com/login", "https://github.com/")).toBe(true);
  });

  it("matches subdomains either way", () => {
    expect(isLoginForPage("mail.example", "https://accounts.mail.example/signin")).toBe(true);
    expect(isLoginForPage("https://accounts.mail.example", "https://mail.example/")).toBe(true);
  });

  it("doesn't match a look-alike site or an item without a website", () => {
    expect(isLoginForPage("github.com", "https://github.com.evil.example/login")).toBe(false);
    expect(isLoginForPage("github.com", "https://evilgithub.com/")).toBe(false);
    expect(isLoginForPage(undefined, "https://github.com/")).toBe(false);
  });
});
