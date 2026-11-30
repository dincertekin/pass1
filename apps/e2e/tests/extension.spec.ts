import { chromium, test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fillLoginForm } from "../../extension/src/fill-page";
import { addItem, MASTER_PASSWORD, registerNewAccount } from "./fixtures";

// The browser extension (apps/extension, built by `npm run build`) in Playwright's Chromium,
// against the test server. Branded Google Chrome no longer loads unpacked extensions from the
// command line, so these tests launch Playwright's own Chromium.

const EXTENSION_DIST = join(import.meta.dirname, "..", "..", "extension", "dist");
const TEST_SERVER = "http://localhost:3200";

/**
 * A copy of the built extension that already may reach localhost. The real one asks the person
 * when they choose a server, and a test can't click the browser's own permission prompt.
 */
function extensionForTests(): string {
  const dir = mkdtempSync(join(tmpdir(), "pass1-extension-"));
  cpSync(EXTENSION_DIST, dir, { recursive: true });
  const manifestPath = join(dir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  writeFileSync(manifestPath, JSON.stringify({ ...manifest, host_permissions: ["http://localhost/*"] }));
  return dir;
}

/** Fails the test on CSP violations and page errors in the popup, like the web's page fixture. */
function watchForProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`Uncaught: ${error.message}`));
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) problems.push(message.text());
  });
  return problems;
}

/** Runs the fill function in the page from its source text, the way chrome.scripting does. */
function runFill(page: Page, ...args: Parameters<typeof fillLoginForm>) {
  return page.evaluate(`(${fillLoginForm.toString()})(${args.map((arg) => JSON.stringify(arg)).join(", ")})`);
}

// Its own browser, beside the normal one that the web steps (signing up) use, like other tests.
const test = base.extend<{ extensionContext: BrowserContext; extensionId: string }>({
  extensionContext: async ({}, use) => {
    const dir = extensionForTests();
    const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "pass1-profile-")), {
      channel: "chromium",
      baseURL: TEST_SERVER,
      args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ extensionContext }, use) => {
    const worker = extensionContext.serviceWorkers()[0] ?? (await extensionContext.waitForEvent("serviceworker"));
    await use(new URL(worker.url()).host);
  },
});

test.describe("The browser extension", () => {
  test.slow();

  test("connects to the server, logs in, lists the logins, and locks", async ({ page, extensionContext, extensionId }) => {
    const email = await registerNewAccount(page);
    await addItem(page, { name: "Test site", username: "ada", password: "site-pass-1", url: "localhost" });

    const popup = await extensionContext.newPage();
    const problems = watchForProblems(popup);
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);

    await popup.getByLabel("Server address").fill(TEST_SERVER);
    await popup.getByRole("button", { name: "Use this server" }).click();
    await popup.getByLabel("Email").fill(email);
    await popup.getByLabel("Master password").fill(MASTER_PASSWORD);
    await popup.getByRole("button", { name: "Log in" }).click();
    await expect(popup.getByText("Test site")).toBeVisible({ timeout: 15_000 });

    await popup.getByRole("button", { name: "Lock now" }).click();
    await expect(popup.getByRole("heading", { name: "Unlock your vault" })).toBeVisible();
    // A reopened popup stays locked: the vault key is gone from the session storage too.
    await popup.reload();
    await popup.getByLabel("Master password").fill(MASTER_PASSWORD);
    await popup.getByRole("button", { name: "Unlock" }).click();
    await expect(popup.getByText("Test site")).toBeVisible({ timeout: 15_000 });

    expect(problems, "CSP violations or page errors").toEqual([]);
  });

  test("fills a login form, and refuses when the tab moved to another site first", async ({ page }) => {
    await page.route("https://login.example/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<form>
          <input type="hidden" name="csrf">
          <input type="email" name="email">
          <input type="password" name="old" style="display:none">
          <input type="password" name="password">
        </form>
        <script>window.inputEvents = 0; document.addEventListener("input", () => window.inputEvents++);</script>`,
      }),
    );
    await page.goto("https://login.example/");

    expect(await runFill(page, "ada@example.com", "s3cret", "https:", "elsewhere.example")).toBe("pageChanged");
    expect(await page.locator('input[name="password"]').inputValue()).toBe("");

    expect(await runFill(page, "ada@example.com", "s3cret", "https:", "login.example")).toBe("filled");
    expect(await page.locator('input[name="email"]').inputValue()).toBe("ada@example.com");
    expect(await page.locator('input[name="password"]').inputValue()).toBe("s3cret");
    expect(await page.locator('input[name="old"]').inputValue()).toBe("");
    // Sites built with React and the like only notice values that come with input events.
    expect(await page.evaluate(() => (window as unknown as { inputEvents: number }).inputEvents)).toBe(2);
  });
});
