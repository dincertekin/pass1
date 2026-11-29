import { ApiRequestError, type ApiClient } from "@pass1/core";
import { createVaultCrypto, webCryptoProvider } from "@pass1/crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { isConflict, isWrongPassword, loadVault, lock, logIn, logOut, restoreSession, saveItem, trashItem, unlock, unlockWithBiometrics, type SessionDeps } from "./session";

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
  const item = { id: itemId, revision: 1, createdAt: 0, updatedAt: 0, deletedAt: null as number | null, data: await vault.encryptItem(vaultKey, itemId, { name: "GitHub", password: "gh-secret-111" }) };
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
    createItem: async ({ id, data }: { id: string; data: typeof item.data }) => {
      online();
      const row = { id, revision: 1, createdAt: 1, updatedAt: 1, deletedAt: null, data };
      state.items.push(row);
      return row;
    },
    updateItem: async (id: string, { data, revision }: { data: typeof item.data; revision: number }) => {
      online();
      const index = state.items.findIndex((row) => row.id === id);
      if (state.items[index]!.revision !== revision) throw new ApiRequestError(409, "CONFLICT", "This item was changed somewhere else.");
      state.items[index] = { ...state.items[index]!, data, revision: revision + 1, updatedAt: 2 };
      return state.items[index]!;
    },
    trashItem: async (id: string) => {
      online();
      const index = state.items.findIndex((row) => row.id === id);
      state.items[index] = { ...state.items[index]!, deletedAt: 3, revision: state.items[index]!.revision + 1 };
      return state.items[index]!;
    },
  } as unknown as ApiClient;
  return { api, state };
}

let server: Awaited<ReturnType<typeof makeServer>>;
let stored: string | null;
let keysForgotten: number;
let deps: SessionDeps<CryptoKey>;
/** A fake Secure Enclave: holds the copy, and "matches" a face only when told to. */
let enclave: { copy: CryptoKey | null; faceMatches: boolean; cancelled: boolean };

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
    biometrics: {
      kind: () => "faceID",
      isOn: () => enclave.copy !== null,
      turnOn: async (vaultKey) => void (enclave.copy = vaultKey),
      unlock: async () => {
        if (enclave.cancelled) throw new Error("cancelled");
        return enclave.faceMatches ? enclave.copy : null;
      },
      turnOff: () => void (enclave.copy = null),
    },
  };
  enclave = { copy: null, faceMatches: true, cancelled: false };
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

describe("Adding and editing items on the phone", () => {
  async function unlocked() {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") throw new Error("not unlocked");
    return session.vaultKey;
  }

  it("adds an item that the server holds only as ciphertext, and that reads back", async () => {
    const vaultKey = await unlocked();
    await saveItem(deps, vaultKey, null, { name: "Bank", password: "Xp4$wN7!", notes: "Branch 0042" });
    expect(JSON.stringify(server.state.items)).not.toContain("Xp4$wN7!");
    const names = (await loadVault(deps, vaultKey)).map((entry) => entry.item?.name).sort();
    expect(names).toEqual(["Bank", "GitHub"]);
  });

  it("saves an edit, and refuses one based on an old version instead of overwriting", async () => {
    const vaultKey = await unlocked();
    const [entry] = await loadVault(deps, vaultKey);
    const saved = await saveItem(deps, vaultKey, entry!, { ...entry!.item!, password: "new-secret" });
    expect(saved.revision).toBe(2);

    const stale = saveItem(deps, vaultKey, entry!, { ...entry!.item!, password: "older-edit" });
    await expect(stale.catch((error) => isConflict(error))).resolves.toBe(true);
    expect((await loadVault(deps, vaultKey))[0]!.item?.password).toBe("new-secret");
  });

  it("moves an item to the trash", async () => {
    const vaultKey = await unlocked();
    const [entry] = await loadVault(deps, vaultKey);
    expect((await trashItem(deps, entry!)).deletedAt).not.toBeNull();
  });
});

describe("Unlocking with Face ID", () => {
  async function lockedWithFaceIdOn() {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") throw new Error("not unlocked");
    await deps.biometrics.turnOn(session.vaultKey);
    const locked = lock(deps, session);
    if (locked.status !== "locked") throw new Error("not locked");
    return locked;
  }

  it("opens the vault without the master password once turned on", async () => {
    const locked = await lockedWithFaceIdOn();
    const unlocked = await unlockWithBiometrics(deps, locked.account, "Unlock your vault");
    expect(unlocked?.status).toBe("unlocked");
    if (unlocked?.status !== "unlocked") return;
    expect((await loadVault(deps, unlocked.vaultKey)).map((entry) => entry.item?.name)).toEqual(["GitHub"]);
  });

  it("falls back to the master password when the copy is gone, as after adding a new face", async () => {
    const locked = await lockedWithFaceIdOn();
    enclave.faceMatches = false;
    expect(await unlockWithBiometrics(deps, locked.account, "Unlock your vault")).toBeNull();
  });

  it("stays locked when the person cancels", async () => {
    const locked = await lockedWithFaceIdOn();
    enclave.cancelled = true;
    await expect(unlockWithBiometrics(deps, locked.account, "Unlock your vault")).rejects.toThrow();
  });

  it("turns off on logout, so the next person on this phone can't use it", async () => {
    await lockedWithFaceIdOn();
    await logOut(deps);
    expect(deps.biometrics.isOn()).toBe(false);
  });
});
