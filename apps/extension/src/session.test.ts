import { ApiRequestError, type ApiClient } from "@pass1/core";
import { createVaultCrypto, webCryptoProvider } from "@pass1/crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { AUTO_LOCK_MS, chooseServer, loadLogins, lock, logIn, logOut, readState, unlock, type ExtensionDeps, type Store } from "./session";

// The extension's session on Node: the browser's crypto, in-memory storage areas and a fake server.

const vault = createVaultCrypto(webCryptoProvider);
const SERVER = "https://pass1.example.com";
const EMAIL = "ada@example.com";
const PASSWORD = "orbit lantern quiet harbor 47";
const FAST_KDF = { memoryKiB: 1024, iterations: 1, parallelism: 1 };

class MemoryStore implements Store {
  readonly values = new Map<string, unknown>();
  async get(key: string) {
    return this.values.get(key);
  }
  async set(key: string, value: unknown) {
    this.values.set(key, value);
  }
  async remove(keys: string[]) {
    for (const key of keys) this.values.delete(key);
  }
}

async function makeServer() {
  const salt = vault.generateSalt();
  const { authKey, encryptionKey } = await vault.deriveKeys(PASSWORD, salt, FAST_KDF);
  const { vaultKey, wrappedVaultKey } = await vault.createVaultKey(encryptionKey);
  const row = (id: string, item: object, deletedAt: number | null = null) =>
    vault.encryptItem(vaultKey, id, item as never).then((data) => ({ id, revision: 1, createdAt: 0, updatedAt: 0, deletedAt, data }));
  const items = [
    await row("00000000-0000-4000-8000-000000000001", { name: "GitHub", password: "gh-pass", url: "github.com" }),
    await row("00000000-0000-4000-8000-000000000002", { name: "Old forum", password: "x" }, 5),
  ];
  const account = { user: { id: crypto.randomUUID(), email: EMAIL, plan: "free" as const }, kdfSalt: salt, kdfParams: FAST_KDF, wrappedVaultKey };
  const state = { sessions: new Set<string>(), loginsAsked: [] as { deviceName: string }[] };

  const createApi = (_serverUrl: string, token: string | null) =>
    ({
      prelogin: async () => ({ kdfSalt: salt, kdfParams: FAST_KDF }),
      login: async (email: string, key: string, appSession: { deviceName: string }) => {
        if (email !== EMAIL || key !== authKey) throw new ApiRequestError(401, "INVALID_CREDENTIALS", "Wrong email or password.");
        state.loginsAsked.push(appSession);
        const sessionToken = crypto.randomUUID();
        state.sessions.add(sessionToken);
        return { ...account, sessionToken };
      },
      logout: async () => void (token && state.sessions.delete(token)),
      listItems: async () => {
        if (!token || !state.sessions.has(token)) throw new ApiRequestError(401, "UNAUTHENTICATED", "Log in again.");
        return { items, deletedIds: [], version: 2, hasMore: false, replacesAll: true };
      },
    }) as unknown as ApiClient;
  return { createApi, state };
}

let server: Awaited<ReturnType<typeof makeServer>>;
let local: MemoryStore;
let session: MemoryStore;
let nowMs: number;
let scheduledLocks: number[];
let deps: ExtensionDeps;

beforeEach(async () => {
  server = await makeServer();
  local = new MemoryStore();
  session = new MemoryStore();
  nowMs = 1_800_000_000_000;
  scheduledLocks = [];
  deps = {
    local,
    session,
    createApi: server.createApi,
    vault,
    deriveKeys: (password, salt, params) => vault.deriveKeys(password, salt, params),
    scheduleLock: async (atMs) => void scheduledLocks.push(atMs),
    now: () => nowMs,
    deviceName: "pass1 extension, Chrome on macOS",
  };
  await chooseServer(deps, SERVER);
});

/** Logs in and returns the unlocked state. */
async function loggedIn() {
  const state = await logIn(deps, SERVER, EMAIL, PASSWORD);
  if (state.status !== "unlocked") throw new Error("not unlocked");
  return state;
}

describe("Logging in from the extension", () => {
  it("unlocks, names this browser for the Devices list, and lists the logins without the trash", async () => {
    const state = await loggedIn();
    expect(server.state.loginsAsked).toEqual([{ deviceName: "pass1 extension, Chrome on macOS" }]);
    const logins = await loadLogins(deps, state);
    expect(logins.map((entry) => entry.item?.name)).toEqual(["GitHub"]);
  });

  it("keeps the vault key only in memory-only session storage, never on disk", async () => {
    await loggedIn();
    expect(JSON.stringify([...local.values])).not.toContain(String(session.values.get("vaultKey")));
    expect(session.values.get("vaultKey")).toEqual(expect.any(String));
  });

  it("starts with choosing a server, and forgets the session when the server changes", async () => {
    await loggedIn();
    await chooseServer(deps, "https://other.example.com");
    expect(await readState(deps)).toEqual({ status: "loggedOut", serverUrl: "https://other.example.com" });
  });
});

describe("Opening the popup again", () => {
  it("stays unlocked within the auto-lock time, and pushes it back", async () => {
    await loggedIn();
    nowMs += AUTO_LOCK_MS - 1000;
    expect((await readState(deps)).status).toBe("unlocked");
    expect(scheduledLocks.at(-1)).toBe(nowMs + AUTO_LOCK_MS);
  });

  it("locks once the auto-lock time has passed, even if the alarm never fired", async () => {
    await loggedIn();
    nowMs += AUTO_LOCK_MS;
    expect((await readState(deps)).status).toBe("locked");
    expect(session.values.has("vaultKey")).toBe(false);
  });

  it("unlocks with the master password, without the server, and refuses a wrong one", async () => {
    const { account } = await loggedIn();
    await lock(deps);
    await expect(unlock(deps, { serverUrl: SERVER, account }, "wrong")).rejects.toThrow();
    const state = await unlock(deps, { serverUrl: SERVER, account }, PASSWORD);
    expect(state.status).toBe("unlocked");
  });
});

describe("Logging out", () => {
  it("ends the session on the server and forgets everything here", async () => {
    await loggedIn();
    expect(await logOut(deps, SERVER)).toEqual({ status: "loggedOut", serverUrl: SERVER });
    expect(server.state.sessions.size).toBe(0);
    expect([...local.values.keys()]).toEqual(["server"]);
    expect(session.values.size).toBe(0);
  });

  it("logs out here too when the session was ended elsewhere", async () => {
    const state = await loggedIn();
    server.state.sessions.clear();
    await expect(loadLogins(deps, state)).rejects.toThrow(ApiRequestError);
    expect((await readState(deps)).status).toBe("loggedOut");
  });
});
