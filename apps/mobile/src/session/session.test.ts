import { ApiRequestError, type ApiClient } from "@pass1/core";
import { createVaultCrypto, webCryptoProvider } from "@pass1/crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { isWrongPassword, loadVault, lock, logIn, logOut, restoreSession, unlock, type SessionDeps } from "./session";

// The phone's session logic, on Node: the browser's crypto provider (which passes the same
// conformance checks as the phone's) and a fake server that keeps one account and one item.

const vault = createVaultCrypto(webCryptoProvider);
const EMAIL = "ada@example.com";
const PASSWORD = "orbit lantern quiet harbor 47";
const FAST_KDF = { memoryKiB: 1024, iterations: 1, parallelism: 1 };

async function makeServer() {
  const salt = vault.generateSalt();
  const { authKey, encryptionKey } = await vault.deriveKeys(PASSWORD, salt, FAST_KDF);
  const { vaultKey, wrappedVaultKey } = await vault.createVaultKey(encryptionKey);
  const itemId = vault.newItemId();
  const item = { id: itemId, revision: 1, createdAt: 0, updatedAt: 0, deletedAt: null, data: await vault.encryptItem(vaultKey, itemId, { name: "GitHub", password: "gh-secret-111" }) };
  const account = { user: { id: crypto.randomUUID(), email: EMAIL, plan: "free" as const }, kdfSalt: salt, kdfParams: FAST_KDF, wrappedVaultKey };
  const state = { sessions: new Set<string>(), sentToken: null as string | null, reachable: true, items: [item] };

  const fail = (code: "INVALID_CREDENTIALS" | "UNAUTHENTICATED", status: number) => new ApiRequestError(status, code, code);
  const online = () => {
    if (!state.reachable) throw new ApiRequestError(0, "INTERNAL", "offline", "errors.offline");
  };
  const api = {
    prelogin: async () => (online(), { kdfSalt: salt, kdfParams: FAST_KDF }),
    login: async (email: string, key: string, appSession?: { deviceName: string }) => {
      online();
      if (email !== EMAIL || key !== authKey || !appSession) throw fail("INVALID_CREDENTIALS", 401);
      const sessionToken = crypto.randomUUID();
      state.sessions.add(sessionToken);
      return { ...account, sessionToken };
    },
    me: async () => {
      online();
      if (!state.sentToken || !state.sessions.has(state.sentToken)) throw fail("UNAUTHENTICATED", 401);
      return account;
    },
    logout: async () => {
      online();
      if (state.sentToken) state.sessions.delete(state.sentToken);
    },
    listItems: async () => (online(), { items: state.items, deletedIds: [], version: 1, hasMore: false, replacesAll: true }),
  } as unknown as ApiClient;
  return { api, state };
}

let server: Awaited<ReturnType<typeof makeServer>>;
let stored: string | null;
let keysForgotten: number;
let deps: SessionDeps<CryptoKey>;

beforeEach(async () => {
  server = await makeServer();
  stored = null;
  keysForgotten = 0;
  deps = {
    api: server.api,
    vault,
    tokens: { read: async () => stored, write: async (token) => void (stored = token) },
    useToken: (token) => void (server.state.sentToken = token),
    forgetKeys: () => void keysForgotten++,
    deviceName: "Ada's iPhone",
  };
});

describe("Logging in on the phone", () => {
  it("unlocks the vault and keeps the session token in the Keychain, not in the app's state", async () => {
    const session = await logIn(deps, EMAIL, PASSWORD);
    expect(session.status).toBe("unlocked");
    expect(stored).toEqual(expect.any(String));
    expect(JSON.stringify(session)).not.toContain(stored!);
    if (session.status !== "unlocked") return;
    const entries = await loadVault(deps, session.vaultKey);
    expect(entries.map((entry) => entry.item?.name)).toEqual(["GitHub"]);
  });

  it("stores nothing when the master password is wrong", async () => {
    await expect(logIn(deps, EMAIL, "wrong password")).rejects.toThrow(ApiRequestError);
    expect(stored).toBeNull();
  });
});

describe("Opening the app again", () => {
  it("needs only the master password, which never leaves the phone", async () => {
    await logIn(deps, EMAIL, PASSWORD);
    const restored = await restoreSession(deps);
    expect(restored.status).toBe("locked");
    if (restored.status !== "locked") return;

    await expect(unlock(deps, restored.account, "wrong password").catch((error) => isWrongPassword(error))).resolves.toBe(true);
    expect((await unlock(deps, restored.account, PASSWORD)).status).toBe("unlocked");
  });

  it("logs out when the session was ended elsewhere, and forgets the token", async () => {
    await logIn(deps, EMAIL, PASSWORD);
    server.state.sessions.clear();
    expect(await restoreSession(deps)).toEqual({ status: "loggedOut" });
    expect(stored).toBeNull();
  });

  it("starts logged out when there's no token", async () => {
    expect(await restoreSession(deps)).toEqual({ status: "loggedOut" });
  });
});

describe("Locking and logging out", () => {
  it("locking drops the keys from native memory", async () => {
    const locked = lock(deps, await logIn(deps, EMAIL, PASSWORD));
    expect(locked.status).toBe("locked");
    expect(keysForgotten).toBe(1);
  });

  it("logging out forgets the token even without a connection", async () => {
    await logIn(deps, EMAIL, PASSWORD);
    server.state.reachable = false;
    expect(await logOut(deps)).toEqual({ status: "loggedOut" });
    expect(stored).toBeNull();
    expect(keysForgotten).toBe(1);
  });
});

describe("Reading the vault", () => {
  it("shows a tampered item as unreadable, never as someone else's data", async () => {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") return;
    const [item] = server.state.items;
    server.state.items = [{ ...item!, id: crypto.randomUUID() }]; // the same ciphertext under another ID
    const [entry] = await loadVault(deps, session.vaultKey);
    expect(entry!.item).toBeNull();
  });
});
