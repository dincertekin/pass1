import type { VaultEntry } from "@pass1/core";
import { conformanceChecks } from "@pass1/crypto";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AppState, StyleSheet, Text, View } from "react-native";
import { clipboard } from "./clipboard/app-clipboard";
import { ClipboardNotice } from "./clipboard/ClipboardNotice";
import { BUILT_IN_SERVER_URL } from "./config";
import { nativeCryptoProvider } from "./crypto/native-provider";
import { errorMessage } from "./error-message";
import { t } from "./i18n";
import { EditorScreen } from "./screens/EditorScreen";
import { ItemScreen } from "./screens/ItemScreen";
import { BIOMETRIC_LABELS, SettingsScreen } from "./screens/SettingsScreen";
import { LoginScreen, UnlockScreen, type BiometricOption } from "./screens/AuthScreen";
import { ServerScreen } from "./screens/ServerScreen";
import { VaultScreen } from "./screens/VaultScreen";
import { readChosenServer, saveChosenServer } from "./server/server-choice";
import { createAppSession } from "./session/app-session";
import { changeMasterPassword, listDevices, logOutDevice, logOutOtherDevices, lock, logIn, logOut, restoreSession, unlock, unlockWithBiometrics, type Account, type SessionDeps, type SessionState } from "./session/session";
import { deleteForever, loadVault, pendingChangeCount, restoreItem, saveItem, trashItem } from "./session/vault-sync";
import { Button, Notice } from "./ui/controls";
import { useColors } from "./ui/theme";
import { useVaultHealth } from "./vault/use-vault-health";

// The phone app's root: which screen shows, and the rules around it.
// - This device's crypto must pass every conformance check before a vault is opened.
// - The vault locks as soon as the app stops being active, so the app switcher's snapshot
//   shows the unlock screen, never passwords.

type CryptoState = "checking" | "ready" | "failed";

// One shared empty list, so the health hook doesn't see a "new" vault on every render before loading.
const NO_ENTRIES: VaultEntry[] = [];
type Screen = { status: "starting" } | { status: "unreachable"; message: string } | SessionState;

/** Runs every conformance check. Output: true only if all pass. */
async function cryptoPassesChecks(): Promise<boolean> {
  for (const check of conformanceChecks(nativeCryptoProvider)) {
    try {
      await check.run();
    } catch (error) {
      console.error(`Crypto check failed: ${check.name}`, error);
      return false;
    }
  }
  return true;
}

/** The unlock screen's Face ID or Touch ID button, when it's turned on and usable here. */
function biometricOption(deps: SessionDeps, account: Account, show: (screen: Screen) => void): BiometricOption | null {
  const kind = deps.biometrics.kind();
  if (!kind || !deps.biometrics.isOn()) return null;
  return {
    label: t(BIOMETRIC_LABELS[kind]),
    unlock: async () => {
      const unlocked = await unlockWithBiometrics(deps, account, t("unlock.title"));
      if (unlocked) show(unlocked);
      return unlocked !== null;
    },
  };
}

/**
 * Logging out deletes the offline copy, so changes still waiting there would be lost.
 * Input: how many are waiting, and the log out itself. Asks first when any are waiting.
 */
function confirmLosingChanges(pendingCount: number, logOutNow: () => void) {
  if (pendingCount === 0) return logOutNow();
  Alert.alert(t("mobile.logOutPendingTitle"), t("mobile.logOutPendingMessage", { count: pendingCount }), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("common.logOut"), style: "destructive", onPress: logOutNow },
  ]);
}

function Message({ text, action }: { text: string; action?: { label: string; onPress: () => void } }) {
  const color = useColors();
  return (
    <View style={[styles.center, { backgroundColor: color("bg") }]}>
      <Notice>{text}</Notice>
      {action ? <Button title={action.label} variant="secondary" onPress={action.onPress} /> : null}
    </View>
  );
}

function Vault({ deps, account, vaultKey, onAccountChanged, onLock, onLogOut }: {
  deps: SessionDeps;
  account: Account;
  vaultKey: string;
  /** After a master password change: the account's new key material. */
  onAccountChanged: (account: Account) => void;
  onLock: () => void;
  onLogOut: () => void;
}) {
  const [entries, setEntries] = useState<VaultEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<VaultEntry | null>(null);
  // "new" for a new item, an entry for editing it, null when not editing.
  const [editing, setEditing] = useState<VaultEntry | "new" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const health = useVaultHealth(entries ?? NO_ENTRIES);
  const devicesActions = useMemo(
    () => ({ load: () => listDevices(deps), logOut: (id: string) => logOutDevice(deps, id), logOutOthers: () => logOutOtherDevices(deps) }),
    [deps],
  );

  /** Puts a saved or trashed entry into the list, replacing its old version. */
  function remember(saved: VaultEntry) {
    setEntries((current) => [...(current ?? []).filter((entry) => entry.id !== saved.id), saved]);
  }

  /** Runs a change to the open item. Output: nothing; a failure shows on the vault screen. */
  function change(action: () => Promise<VaultEntry | null>, closeAfter: boolean) {
    void action().then(
      (changed) => {
        if (changed) remember(changed);
        setOpen(closeAfter ? null : changed);
        void countPending();
      },
      (caught) => {
        setError(errorMessage(caught));
        setOpen(null);
      },
    );
  }

  /** After a change, which may have joined the queue or emptied it. */
  async function countPending() {
    setPendingCount(await pendingChangeCount(deps, account));
  }

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const loaded = await loadVault(deps, account, vaultKey);
      setEntries(loaded.entries);
      setOffline(loaded.offline);
      setPendingCount(loaded.pendingCount);
      // A waiting change the server refused (a full plan, say) is shown; it stays queued.
      setError(loaded.sendError ? errorMessage(loaded.sendError) : null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setRefreshing(false);
  }, [deps, account, vaultKey]);

  useEffect(() => void refresh(), [refresh]);

  if (settingsOpen) {
    return (
      <SettingsScreen
        email={account.user.email}
        onChangePassword={async (current, next) => onAccountChanged(await changeMasterPassword(deps, account, current, next))}
        devices={devicesActions}
        biometricKind={deps.biometrics.kind()}
        biometricOn={deps.biometrics.isOn()}
        onBiometricChange={async (on) => (on ? deps.biometrics.turnOn(vaultKey) : deps.biometrics.turnOff())}
        onLogOut={() => confirmLosingChanges(pendingCount, onLogOut)}
        onBack={() => setSettingsOpen(false)}
      />
    );
  }
  if (editing) {
    return (
      <EditorScreen
        entry={editing === "new" ? null : editing}
        onCancel={() => setEditing(null)}
        onReload={() => void refresh().then(() => (setEditing(null), setOpen(null)))}
        onSave={async (item) => {
          const saved = await saveItem(deps, account, vaultKey, editing === "new" ? null : editing, item);
          remember(saved);
          setEditing(null);
          setOpen(saved);
          void countPending();
        }}
      />
    );
  }
  if (open) {
    return (
      <ItemScreen
        entry={open}
        health={health.get(open.id)}
        onBack={() => setOpen(null)}
        onEdit={() => setEditing(open)}
        onFavorite={() => change(() => saveItem(deps, account, vaultKey, open, { ...open.item!, favorite: !open.item!.favorite }), false)}
        onTrash={() => change(() => trashItem(deps, account, vaultKey, open), true)}
        onRestore={() => change(() => restoreItem(deps, account, vaultKey, open), true)}
        onDeleteForever={() =>
          change(async () => {
            await deleteForever(deps, account, open);
            setEntries((current) => (current ?? []).filter((entry) => entry.id !== open.id));
            return null;
          }, true)
        }
      />
    );
  }
  return (
    <VaultScreen entries={entries} health={health} error={error} offline={offline} pendingCount={pendingCount} refreshing={refreshing} onRefresh={() => void refresh()} onOpen={setOpen} onNew={() => setEditing("new")} onSettings={() => setSettingsOpen(true)} onLock={onLock} />
  );
}

function Pass1({ serverUrl, onChangeServer }: { serverUrl: string; onChangeServer: () => void }) {
  const color = useColors();
  const deps = useMemo(() => createAppSession(serverUrl), [serverUrl]);
  const [crypto, setCrypto] = useState<CryptoState>("checking");
  const [screen, setScreen] = useState<Screen>({ status: "starting" });

  const start = useCallback(() => {
    setScreen({ status: "starting" });
    restoreSession(deps).then(setScreen, (error) => setScreen({ status: "unreachable", message: errorMessage(error) }));
  }, [deps]);

  useEffect(() => {
    void cryptoPassesChecks().then((passed) => setCrypto(passed ? "ready" : "failed"));
    start();
    // The server ended this session (logged out elsewhere, password changed): forget it here too.
    deps.api.setSessionEndedHandler(() => void logOut(deps).then(setScreen));
  }, [deps, start]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") setScreen((current) => (current.status === "unlocked" ? lock(deps, current) : current));
    });
    return () => subscription.remove();
  }, [deps]);

  if (crypto === "failed") return <Message text={t("mobile.cryptoFailed")} />;
  const cryptoReady = crypto === "ready";

  switch (screen.status) {
    case "starting":
      // Only for the moment it takes to read the Keychain.
      return <View style={[styles.center, { backgroundColor: color("bg") }]} />;
    case "unreachable":
      return <Message text={screen.message} action={{ label: t("common.tryAgain"), onPress: start }} />;
    case "loggedOut":
      return <LoginScreen cryptoReady={cryptoReady} serverUrl={serverUrl} onChangeServer={onChangeServer} onLogIn={async (email, password) => setScreen(await logIn(deps, email, password))} />;
    case "locked":
      return (
        <UnlockScreen
          email={screen.account.user.email}
          cryptoReady={cryptoReady}
          biometric={biometricOption(deps, screen.account, setScreen)}
          onUnlock={async (password) => setScreen(await unlock(deps, screen.account, password))}
          onLogOut={() =>
            void pendingChangeCount(deps, screen.account).then((count) => confirmLosingChanges(count, () => void logOut(deps).then(setScreen)))
          }
        />
      );
    case "unlocked":
      return (
        <Vault
          deps={deps}
          account={screen.account}
          vaultKey={screen.vaultKey}
          onAccountChanged={(account) => setScreen({ ...screen, account })}
          onLock={() => {
            // Pressing Lock clears a copied password at once. Leaving the app doesn't (see clipboard.ts).
            void clipboard.clearNow();
            setScreen(lock(deps, screen));
          }}
          onLogOut={() => {
            void clipboard.clearNow();
            void logOut(deps).then(setScreen);
          }}
        />
      );
  }
}

type ServerState = { status: "reading" } | { status: "choosing"; current: string | null } | { status: "chosen"; url: string };

/** Which server to use: the one chosen on this phone, else the one the app was built for, else ask. */
function ServerGate() {
  const color = useColors();
  const [server, setServer] = useState<ServerState>({ status: "reading" });

  useEffect(() => {
    const fallback = (): ServerState => (BUILT_IN_SERVER_URL ? { status: "chosen", url: BUILT_IN_SERVER_URL } : { status: "choosing", current: null });
    void readChosenServer().then(
      (chosen) => setServer(chosen ? { status: "chosen", url: chosen } : fallback()),
      () => setServer(fallback()),
    );
  }, []);

  function choose(url: string) {
    void saveChosenServer(url);
    setServer({ status: "chosen", url });
  }

  if (server.status === "reading") return <View style={[styles.center, { backgroundColor: color("bg") }]} />;
  if (server.status === "choosing") {
    const { current } = server;
    return <ServerScreen current={current ?? BUILT_IN_SERVER_URL} builtIn={BUILT_IN_SERVER_URL} onChosen={choose} onBack={current ? () => setServer({ status: "chosen", url: current }) : null} />;
  }
  // Keyed by server, so nothing from one server's session carries over to another's.
  return <Pass1 key={server.url} serverUrl={server.url} onChangeServer={() => setServer({ status: "choosing", current: server.url })} />;
}

export default function App() {
  return (
    <>
      <ServerGate />
      <ClipboardNotice />
      <StatusBar style="auto" />
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
});
