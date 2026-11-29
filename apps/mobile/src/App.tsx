import type { VaultEntry } from "@pass1/core";
import { conformanceChecks } from "@pass1/crypto";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { clipboard } from "./clipboard/app-clipboard";
import { ClipboardNotice } from "./clipboard/ClipboardNotice";
import { SERVER_URL } from "./config";
import { nativeCryptoProvider } from "./crypto/native-provider";
import { errorMessage } from "./error-message";
import { t } from "./i18n";
import { EditorScreen } from "./screens/EditorScreen";
import { ItemScreen } from "./screens/ItemScreen";
import { LoginScreen, UnlockScreen } from "./screens/AuthScreen";
import { VaultScreen } from "./screens/VaultScreen";
import { createAppSession } from "./session/app-session";
import { loadVault, lock, logIn, logOut, restoreSession, saveItem, trashItem, unlock, type SessionDeps, type SessionState } from "./session/session";
import { Button, Notice } from "./ui/controls";
import { useColors } from "./ui/theme";

// The phone app's root: which screen shows, and the rules around it.
// - This device's crypto must pass every conformance check before a vault is opened.
// - The vault locks as soon as the app stops being active, so the app switcher's snapshot
//   shows the unlock screen, never passwords.

type CryptoState = "checking" | "ready" | "failed";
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

function Message({ text, action }: { text: string; action?: { label: string; onPress: () => void } }) {
  const color = useColors();
  return (
    <View style={[styles.center, { backgroundColor: color("bg") }]}>
      <Notice>{text}</Notice>
      {action ? <Button title={action.label} variant="secondary" onPress={action.onPress} /> : null}
    </View>
  );
}

function Vault({ deps, vaultKey, onLock }: { deps: SessionDeps; vaultKey: string; onLock: () => void }) {
  const [entries, setEntries] = useState<VaultEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<VaultEntry | null>(null);
  // "new" for a new item, an entry for editing it, null when not editing.
  const [editing, setEditing] = useState<VaultEntry | "new" | null>(null);

  /** Puts a saved or trashed entry into the list, replacing its old version. */
  function remember(saved: VaultEntry) {
    setEntries((current) => [...(current ?? []).filter((entry) => entry.id !== saved.id), saved]);
  }

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setEntries(await loadVault(deps, vaultKey));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setRefreshing(false);
  }, [deps, vaultKey]);

  useEffect(() => void refresh(), [refresh]);

  if (editing) {
    return (
      <EditorScreen
        entry={editing === "new" ? null : editing}
        onCancel={() => setEditing(null)}
        onReload={() => void refresh().then(() => (setEditing(null), setOpen(null)))}
        onSave={async (item) => {
          const saved = await saveItem(deps, vaultKey, editing === "new" ? null : editing, item);
          remember(saved);
          setEditing(null);
          setOpen(saved);
        }}
      />
    );
  }
  if (open) {
    return (
      <ItemScreen
        entry={open}
        onBack={() => setOpen(null)}
        onEdit={() => setEditing(open)}
        onTrash={() =>
          void trashItem(deps, open).then(
            (trashed) => (remember(trashed), setOpen(null)),
            (caught) => setError(errorMessage(caught)),
          )
        }
      />
    );
  }
  return (
    <VaultScreen entries={entries} error={error} refreshing={refreshing} onRefresh={() => void refresh()} onOpen={setOpen} onNew={() => setEditing("new")} onLock={onLock} />
  );
}

function Pass1({ serverUrl }: { serverUrl: string }) {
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
      return <LoginScreen cryptoReady={cryptoReady} serverUrl={serverUrl} onLogIn={async (email, password) => setScreen(await logIn(deps, email, password))} />;
    case "locked":
      return (
        <UnlockScreen
          email={screen.account.user.email}
          cryptoReady={cryptoReady}
          onUnlock={async (password) => setScreen(await unlock(deps, screen.account, password))}
          onLogOut={() => void logOut(deps).then(setScreen)}
        />
      );
    case "unlocked":
      return (
        <Vault
          deps={deps}
          vaultKey={screen.vaultKey}
          onLock={() => {
            // Pressing Lock clears a copied password at once. Leaving the app doesn't (see clipboard.ts).
            void clipboard.clearNow();
            setScreen(lock(deps, screen));
          }}
        />
      );
  }
}

export default function App() {
  return (
    <>
      {SERVER_URL ? <Pass1 serverUrl={SERVER_URL} /> : <Message text={t("mobile.noServer")} />}
      <ClipboardNotice />
      <StatusBar style="auto" />
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
});
