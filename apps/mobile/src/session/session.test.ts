import { ApiRequestError, type ApiClient } from "@pass1/core";
import { createVaultCrypto, webCryptoProvider } from "@pass1/crypto";
import { KDF_LIMITS } from "@pass1/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { changeMasterPassword, isWrongPassword, listDevices, lock, logIn, logOut, logOutDevice, logOutOtherDevices, restoreSession, unlock, unlockWithBiometrics, type Account, type SessionDeps } from "./session";
import { deleteForever, isConflict, loadVault, restoreItem, saveItem, trashItem } from "./vault-sync";

// The phone's session logic, on Node: the browser's crypto provider (which passes the same
// conformance checks as the phone's) and a fake server that keeps one account and its items.
// Like the real one, the fake server counts vault versions, so syncs can ask for changes only.

const vault = createVaultCrypto(webCryptoProvider);
const EMAIL = "ada@example.com";
const PASSWORD = "orbit lantern quiet harbor 47";
// A fixed clock, so times saved with offline changes are known.
const NOW_MS = 1_800_000_000_000;
const FAST_KDF = { memoryKiB: 1024, iterations: 1, parallelism: 1 };
// The cache only accepts an account the server would accept, so tests of it need real settings.
const MINIMUM_REAL_KDF = { memoryKiB: KDF_LIMITS.memoryKiB.min, iterations: KDF_LIMITS.iterations.min, parallelism: 1 };

async function makeServer(kdfParams = FAST_KDF) {
  const salt = vault.generateSalt();
  const { authKey: firstAuthKey, encryptionKey } = await vault.deriveKeys(PASSWORD, salt, kdfParams);
  let authKey = firstAuthKey;
  const { vaultKey, wrappedVaultKey } = await vault.createVaultKey(encryptionKey);
  const itemId = vault.newItemId();
  const item = { id: itemId, revision: 1, createdAt: 0, updatedAt: 0, deletedAt: null as number | null, data: await vault.encryptItem(vaultKey, itemId, { name: "GitHub", password: "gh-secret-111" }) };
  // Changed in place when the master password changes, like the server's row.
  const account = { user: { id: crypto.randomUUID(), email: EMAIL, plan: "free" as const }, kdfSalt: salt, kdfParams, wrappedVaultKey };
  const state = {
    sessions: new Set<string>(),
    sentToken: null as string | null,
    reachable: true,
    items: [item],
    /** The vault version, and the version at which each item last changed or was deleted forever. */
    version: 1,
    changedAt: new Map([[itemId, 1]]),
    deletedForever: [] as { id: string; version: number }[],
    /** Every `since` a sync asked with, to check that syncs fetch only changes. */
    sinceAsked: [] as number[],
    /** Refuses new items, as when the plan's item limit is reached. */
    planFull: false,
  };
  /** Records a change to an item the way the server's vault_version does. */
  const touch = (id: string) => state.changedAt.set(id, ++state.version);

  const fail = (code: "INVALID_CREDENTIALS" | "UNAUTHENTICATED", status: number) => new ApiRequestError(status, code, code);
  const online = () => {
    if (!state.reachable) throw new ApiRequestError(0, "INTERNAL", "offline", "errors.offline");
  };
  const api = {
    prelogin: async () => (online(), { kdfSalt: account.kdfSalt, kdfParams: account.kdfParams }),
    login: async (email: string, key: string, appSession?: { deviceName: string }) => {
      online();
      if (email !== EMAIL || key !== authKey || !appSession) throw fail("INVALID_CREDENTIALS", 401);
      const sessionToken = crypto.randomUUID();
      state.sessions.add(sessionToken);
      return { ...account, sessionToken };
    },
    changePassword: async (body: { currentAuthKey: string; newAuthKey: string; newKdfSalt: string; newKdfParams: typeof kdfParams; newWrappedVaultKey: typeof wrappedVaultKey }) => {
      online();
      if (body.currentAuthKey !== authKey) throw fail("INVALID_CREDENTIALS", 401);
      authKey = body.newAuthKey;
      Object.assign(account, { kdfSalt: body.newKdfSalt, kdfParams: body.newKdfParams, wrappedVaultKey: body.newWrappedVaultKey });
      for (const token of state.sessions) if (token !== state.sentToken) state.sessions.delete(token);
      return { ...account };
    },
    listSessions: async () => {
      online();
      return { sessions: [...state.sessions].map((token) => ({ id: token, createdAt: 0, lastUsedAt: 0, userAgent: null, deviceName: "A phone", current: token === state.sentToken })) };
    },
    revokeSession: async (id: string) => {
      online();
      state.sessions.delete(id);
    },
    revokeOtherSessions: async () => {
      online();
      for (const token of state.sessions) if (token !== state.sentToken) state.sessions.delete(token);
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
    listItems: async (since: number) => {
      online();
      state.sinceAsked.push(since);
      const replacesAll = since === 0 || since > state.version;
      const after = replacesAll ? 0 : since;
      return {
        items: state.items.filter((row) => state.changedAt.get(row.id)! > after),
        deletedIds: state.deletedForever.filter((deleted) => deleted.version > after).map((deleted) => deleted.id),
        version: state.version,
        hasMore: false,
        replacesAll,
      };
    },
    createItem: async ({ id, data }: { id: string; data: typeof item.data }) => {
      online();
      if (state.planFull) throw new ApiRequestError(403, "PLAN_LIMIT_REACHED", "Your plan is full.");
      if (state.items.some((row) => row.id === id)) throw new ApiRequestError(409, "CONFLICT", "An item with this ID already exists.");
      const row = { id, revision: 1, createdAt: 1, updatedAt: 1, deletedAt: null, data };
      state.items.push(row);
      touch(id);
      return row;
    },
    updateItem: async (id: string, { data, revision }: { data: typeof item.data; revision: number }) => {
      online();
      const index = state.items.findIndex((row) => row.id === id);
      if (index === -1) throw new ApiRequestError(404, "NOT_FOUND", "Item not found.");
      if (state.items[index]!.revision !== revision) throw new ApiRequestError(409, "CONFLICT", "This item was changed somewhere else.");
      state.items[index] = { ...state.items[index]!, data, revision: revision + 1, updatedAt: 2 };
      touch(id);
      return state.items[index]!;
    },
    trashItem: async (id: string) => {
      online();
      const index = state.items.findIndex((row) => row.id === id);
      state.items[index] = { ...state.items[index]!, deletedAt: 3, revision: state.items[index]!.revision + 1 };
      touch(id);
      return state.items[index]!;
    },
    restoreItem: async (id: string) => {
      online();
      const index = state.items.findIndex((row) => row.id === id);
      state.items[index] = { ...state.items[index]!, deletedAt: null, revision: state.items[index]!.revision + 1 };
      touch(id);
      return state.items[index]!;
    },
    deleteItem: async (id: string) => {
      online();
      deleteItemForever(id);
    },
  } as unknown as ApiClient;
  /** Another device deletes an item forever (emptying the trash). */
  const deleteItemForever = (id: string) => {
    state.items = state.items.filter((row) => row.id !== id);
    state.changedAt.delete(id);
    state.deletedForever.push({ id, version: ++state.version });
  };
  return { api, state, deleteForever: deleteItemForever, touch };
}

let server: Awaited<ReturnType<typeof makeServer>>;
let stored: string | null;
/** The cache file's contents, as the phone would write them. */
let cacheText: string | null;
let keysForgotten: number;
let deps: SessionDeps<CryptoKey>;
/** A fake Secure Enclave: holds the copy, and "matches" a face only when told to. */
let enclave: { copy: CryptoKey | null; faceMatches: boolean; cancelled: boolean };

beforeEach(async () => {
  server = await makeServer();
  stored = null;
  cacheText = null;
  keysForgotten = 0;
  deps = {
    api: server.api,
    vault,
    tokens: { read: async () => stored, write: async (token) => void (stored = token) },
    useToken: (token) => void (server.state.sentToken = token),
    forgetKeys: () => void keysForgotten++,
    deviceName: "Ada's iPhone",
    cache: { read: async () => cacheText, write: async (text) => void (cacheText = text) },
    now: () => NOW_MS,
    copyName: (name) => `${name} (from this phone)`,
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
    const { entries } = await loadVault(deps, session.account, session.vaultKey);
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
    server.touch(server.state.items[0]!.id);
    const [entry] = (await loadVault(deps, session.account, session.vaultKey)).entries;
    expect(entry!.item).toBeNull();
  });
});

describe("Adding and editing items on the phone", () => {
  async function unlocked() {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") throw new Error("not unlocked");
    return session;
  }
  const entriesOf = async ({ account, vaultKey }: { account: Account; vaultKey: CryptoKey }) => (await loadVault(deps, account, vaultKey)).entries;

  it("adds an item that the server holds only as ciphertext, and that reads back", async () => {
    const session = await unlocked();
    await saveItem(deps, session.account, session.vaultKey, null, { name: "Bank", password: "Xp4$wN7!", notes: "Branch 0042" });
    expect(JSON.stringify(server.state.items)).not.toContain("Xp4$wN7!");
    const names = (await entriesOf(session)).map((entry) => entry.item?.name).sort();
    expect(names).toEqual(["Bank", "GitHub"]);
  });

  it("saves an edit, and refuses one based on an old version instead of overwriting", async () => {
    const session = await unlocked();
    const [entry] = await entriesOf(session);
    const saved = await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "new-secret" });
    expect(saved.revision).toBe(2);

    const stale = saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "older-edit" });
    await expect(stale.catch((error) => isConflict(error))).resolves.toBe(true);
    expect((await entriesOf(session))[0]!.item?.password).toBe("new-secret");
  });

  it("moves an item to the trash", async () => {
    const session = await unlocked();
    const [entry] = await entriesOf(session);
    expect((await trashItem(deps, session.account, session.vaultKey, entry!)).deletedAt).not.toBeNull();
  });

  it("restores an item from the trash", async () => {
    const session = await unlocked();
    const trashed = await trashItem(deps, session.account, session.vaultKey, (await entriesOf(session))[0]!);
    expect((await restoreItem(deps, session.account, session.vaultKey, trashed)).deletedAt).toBeNull();
    expect((await entriesOf(session))[0]!.deletedAt).toBeNull();
  });

  it("deletes an item forever, from the server and from this phone", async () => {
    const session = await unlocked();
    const [entry] = await entriesOf(session);
    await deleteForever(deps, session.account, entry!);
    expect(server.state.items).toEqual([]);
    expect(await entriesOf(session)).toEqual([]);
  });

  it("stars an item as a favorite, which is saved encrypted like any other edit", async () => {
    const session = await unlocked();
    const [entry] = await entriesOf(session);
    await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, favorite: true });
    expect((await entriesOf(session))[0]!.item?.favorite).toBe(true);
  });
});

describe("Changing the master password on the phone", () => {
  const NEW_PASSWORD = "copper meadow drift falcon 92";

  it("unlocks with the new password afterwards, not the old one, and the items still open", async () => {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") return;
    const updated = await changeMasterPassword(deps, session.account, PASSWORD, NEW_PASSWORD);

    await expect(unlock(deps, updated, PASSWORD).catch((error) => isWrongPassword(error))).resolves.toBe(true);
    const unlocked = await unlock(deps, updated, NEW_PASSWORD);
    if (unlocked.status !== "unlocked") return;
    const { entries } = await loadVault(deps, updated, unlocked.vaultKey);
    expect(entries[0]!.item?.password).toBe("gh-secret-111");
  });

  it("sends nothing when the current password is wrong", async () => {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") return;
    const saltBefore = (await server.api.me()).kdfSalt;
    await expect(changeMasterPassword(deps, session.account, "not my password", NEW_PASSWORD).catch((error) => isWrongPassword(error))).resolves.toBe(true);
    expect((await server.api.me()).kdfSalt).toBe(saltBefore);
  });
});

describe("Seeing and logging out devices", () => {
  it("lists every device, marks this phone, and logs the others out", async () => {
    await logIn(deps, EMAIL, PASSWORD);
    const thisPhone = server.state.sentToken;
    await logIn(deps, EMAIL, PASSWORD);
    await logIn(deps, EMAIL, PASSWORD);
    const devices = await listDevices(deps);
    expect(devices).toHaveLength(3);
    expect(devices.filter((device) => device.current)).toHaveLength(1);

    const other = devices.find((device) => !device.current && device.id !== thisPhone)!;
    await logOutDevice(deps, other.id);
    expect(await listDevices(deps)).toHaveLength(2);
    await logOutOtherDevices(deps);
    expect((await listDevices(deps)).map((device) => device.current)).toEqual([true]);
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
    expect((await loadVault(deps, unlocked.account, unlocked.vaultKey)).entries.map((entry) => entry.item?.name)).toEqual(["GitHub"]);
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

describe("Opening the vault offline", () => {
  beforeEach(async () => {
    server = await makeServer(MINIMUM_REAL_KDF);
    deps.api = server.api;
  });

  /** Logs in and syncs once, as happens the first time the vault opens on this phone. */
  async function syncedOnce() {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") throw new Error("not unlocked");
    await loadVault(deps, session.account, session.vaultKey);
    return session;
  }

  it("opens and unlocks the last synced vault with no network", async () => {
    lock(deps, await syncedOnce());
    server.state.reachable = false;

    const restored = await restoreSession(deps);
    expect(restored.status).toBe("locked");
    if (restored.status !== "locked") return;
    const session = await unlock(deps, restored.account, PASSWORD);
    if (session.status !== "unlocked") return;
    const loaded = await loadVault(deps, session.account, session.vaultKey);
    expect(loaded.offline).toBe(true);
    expect(loaded.entries.map((entry) => entry.item?.name)).toEqual(["GitHub"]);
  });

  it("keeps only ciphertext on the phone, never a password or an item's name", async () => {
    const session = await syncedOnce();
    await saveItem(deps, session.account, session.vaultKey, null, { name: "Bank", password: "Xp4$wN7!" });
    expect(cacheText).not.toBeNull();
    for (const secret of ["Xp4$wN7!", "Bank", "GitHub", "gh-secret-111", PASSWORD]) expect(cacheText).not.toContain(secret);
  });

  it("fetches only what changed since the last sync", async () => {
    const session = await syncedOnce();
    const versionAfterFirstSync = server.state.version;
    const id = vault.newItemId();
    await server.api.createItem({ id, data: await vault.encryptItem(session.vaultKey, id, { name: "Mail", password: "m" }) });

    const { entries } = await loadVault(deps, session.account, session.vaultKey);
    expect(server.state.sinceAsked).toEqual([0, versionAfterFirstSync]);
    expect(entries.map((entry) => entry.item?.name).sort()).toEqual(["GitHub", "Mail"]);
  });

  it("drops an item that another device deleted forever", async () => {
    const session = await syncedOnce();
    server.deleteForever(server.state.items[0]!.id);
    expect((await loadVault(deps, session.account, session.vaultKey)).entries).toEqual([]);
    server.state.reachable = false;
    expect((await loadVault(deps, session.account, session.vaultKey)).entries).toEqual([]);
  });

  it("shows an item saved on this phone offline, before the next sync", async () => {
    const session = await syncedOnce();
    await saveItem(deps, session.account, session.vaultKey, null, { name: "Bank", password: "p" });
    server.state.reachable = false;
    const names = (await loadVault(deps, session.account, session.vaultKey)).entries.map((entry) => entry.item?.name).sort();
    expect(names).toEqual(["Bank", "GitHub"]);
  });

  it("stops opening the offline copy with the old password once it's changed", async () => {
    const session = await syncedOnce();
    await changeMasterPassword(deps, session.account, PASSWORD, "copper meadow drift falcon 92");
    lock(deps, session);
    server.state.reachable = false;
    const restored = await restoreSession(deps);
    if (restored.status !== "locked") throw new Error("not locked");
    await expect(unlock(deps, restored.account, PASSWORD).catch((error) => isWrongPassword(error))).resolves.toBe(true);
  });

  it("forgets an item deleted forever on this phone, offline too", async () => {
    const session = await syncedOnce();
    const [entry] = (await loadVault(deps, session.account, session.vaultKey)).entries;
    await deleteForever(deps, session.account, entry!);
    server.state.reachable = false;
    expect((await loadVault(deps, session.account, session.vaultKey)).entries).toEqual([]);
  });

  it("still says the server can't be reached when nothing was synced yet", async () => {
    await logIn(deps, EMAIL, PASSWORD);
    server.state.reachable = false;
    await expect(restoreSession(deps)).rejects.toThrow(ApiRequestError);
  });

  it("ignores a damaged cache and syncs the whole vault again", async () => {
    const session = await syncedOnce();
    cacheText = cacheText!.slice(0, 40);
    const loaded = await loadVault(deps, session.account, session.vaultKey);
    expect(server.state.sinceAsked.at(-1)).toBe(0);
    expect(loaded.entries.map((entry) => entry.item?.name)).toEqual(["GitHub"]);
  });

  it("never opens another account's cached vault", async () => {
    const session = await syncedOnce();
    const someoneElse = { ...session.account, user: { ...session.account.user, id: crypto.randomUUID() } };
    server.state.reachable = false;
    await expect(loadVault(deps, someoneElse, session.vaultKey)).rejects.toThrow(ApiRequestError);
  });

  it("deletes the cached vault on logout", async () => {
    await syncedOnce();
    await logOut(deps);
    expect(cacheText).toBeNull();
  });

  it("deletes the cached vault when the session was ended elsewhere", async () => {
    await syncedOnce();
    server.state.sessions.clear();
    expect((await restoreSession(deps)).status).toBe("loggedOut");
    expect(cacheText).toBeNull();
  });
});

describe("Changing the vault offline", () => {
  beforeEach(async () => {
    server = await makeServer(MINIMUM_REAL_KDF);
    deps.api = server.api;
  });

  /** Logs in, syncs once, then loses the network. */
  async function offlineAfterSync() {
    const session = await logIn(deps, EMAIL, PASSWORD);
    if (session.status !== "unlocked") throw new Error("not unlocked");
    await loadVault(deps, session.account, session.vaultKey);
    server.state.reachable = false;
    return { account: session.account, vaultKey: session.vaultKey };
  }

  const load = async ({ account, vaultKey }: { account: Account; vaultKey: CryptoKey }) => loadVault(deps, account, vaultKey);
  const serverPasswords = async (vaultKey: CryptoKey) =>
    Promise.all(server.state.items.map(async (row) => (await vault.decryptItem(vaultKey, row.id, row.data))));

  it("keeps an edit made offline, shows it at once, and sends it when the server is back", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    const saved = await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "edited-offline" });
    expect(saved.item?.password).toBe("edited-offline");

    const offline = await load(session);
    expect(offline).toMatchObject({ offline: true, pendingCount: 1 });
    expect(offline.entries[0]!.item?.password).toBe("edited-offline");

    server.state.reachable = true;
    expect(await load(session)).toMatchObject({ offline: false, pendingCount: 0 });
    expect((await serverPasswords(session.vaultKey)).map((item) => item.password)).toEqual(["edited-offline"]);
  });

  it("adds a new item offline and creates it on the server later", async () => {
    const session = await offlineAfterSync();
    await saveItem(deps, session.account, session.vaultKey, null, { name: "Bank", password: "made-offline" });
    expect((await load(session)).entries.map((entry) => entry.item?.name).sort()).toEqual(["Bank", "GitHub"]);
    server.state.reachable = true;
    await load(session);
    expect((await serverPasswords(session.vaultKey)).map((item) => item.name).sort()).toEqual(["Bank", "GitHub"]);
  });

  it("sends two offline edits of one item as one, so they don't conflict with each other", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    const first = await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "first" });
    await saveItem(deps, session.account, session.vaultKey, first, { ...first.item!, password: "second" });
    expect((await load(session)).pendingCount).toBe(1);

    server.state.reachable = true;
    await load(session);
    expect(server.state.items).toHaveLength(1);
    expect(server.state.items[0]!.revision).toBe(2);
    expect((await serverPasswords(session.vaultKey))[0]!.password).toBe("second");
  });

  it("keeps both versions when another device changed the item meanwhile", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "from-the-phone" });
    server.state.reachable = true;
    // Another device edits the same item first.
    await server.api.updateItem(entry!.id, { data: await vault.encryptItem(session.vaultKey, entry!.id, { name: "GitHub", password: "from-the-laptop" }), revision: 1 });

    const { entries, pendingCount } = await load(session);
    expect(pendingCount).toBe(0);
    const byName = Object.fromEntries(entries.map((shown) => [shown.item!.name, shown.item!.password]));
    expect(byName).toEqual({ GitHub: "from-the-laptop", "GitHub (from this phone)": "from-the-phone" });
  });

  it("doesn't send a change twice when it arrived but the answer was lost", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "sent-once" });
    server.state.reachable = true;
    // The queued ciphertext reached the server, but the phone never heard back.
    const queued = JSON.parse(cacheText!).pending[0];
    await server.api.updateItem(entry!.id, { data: queued.data, revision: 1 });

    const { entries, pendingCount } = await load(session);
    expect(pendingCount).toBe(0);
    expect(entries.map((shown) => shown.item?.password)).toEqual(["sent-once"]);
  });

  it("brings back an item edited offline that was deleted forever elsewhere", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "still-needed" });
    server.state.reachable = true;
    server.deleteForever(entry!.id);

    const { entries } = await load(session);
    expect(entries.map((shown) => [shown.item?.name, shown.item?.password])).toEqual([["GitHub", "still-needed"]]);
  });

  it("moves an item to the trash offline, and on the server later", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    expect((await trashItem(deps, session.account, session.vaultKey, entry!)).deletedAt).not.toBeNull();
    server.state.reachable = true;
    await load(session);
    expect(server.state.items[0]!.deletedAt).not.toBeNull();
  });

  it("keeps a change the server refuses waiting, and says why", async () => {
    const session = await offlineAfterSync();
    await saveItem(deps, session.account, session.vaultKey, null, { name: "Bank", password: "p" });
    server.state.reachable = true;
    server.state.planFull = true;

    const refused = await load(session);
    expect(refused.pendingCount).toBe(1);
    expect(refused.sendError).toBeInstanceOf(ApiRequestError);
    expect(refused.entries.map((shown) => shown.item?.name).sort()).toEqual(["Bank", "GitHub"]);

    server.state.planFull = false;
    expect((await load(session)).pendingCount).toBe(0);
  });

  it("never sends a queued change this vault key didn't make, so a tampered file can't wreck an item", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "real-edit" });
    const file = JSON.parse(cacheText!);
    file.pending[0].data.ciphertext = file.pending[0].data.ciphertext.replace(/^..../, "AAAA");
    cacheText = JSON.stringify(file);
    server.state.reachable = true;

    expect((await load(session)).pendingCount).toBe(0);
    expect((await serverPasswords(session.vaultKey))[0]!.password).toBe("gh-secret-111");
  });

  it("sends a change made back online after the ones still waiting, in order", async () => {
    const session = await offlineAfterSync();
    const [entry] = (await load(session)).entries;
    await saveItem(deps, session.account, session.vaultKey, entry!, { ...entry!.item!, password: "edited-offline" });
    server.state.reachable = true;
    // No sync in between: this save finds the offline edit still waiting, so it queues behind it.
    await saveItem(deps, session.account, session.vaultKey, null, { name: "Bank", password: "added-online" });

    expect((await serverPasswords(session.vaultKey)).map((item) => item.password).sort()).toEqual(["added-online", "edited-offline"]);
    expect((await load(session)).pendingCount).toBe(0);
  });
});
