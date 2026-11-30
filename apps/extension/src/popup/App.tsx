import type { VaultEntry } from "@pass1/core";
import { useCallback, useEffect, useState } from "react";
import { chooseServer, loadLogins, lock, logIn, logOut, readState, unlock, type ExtensionState } from "../session";
import { readActivePage, type ActivePage } from "./active-tab";
import { LoginScreen, ServerScreen, UnlockScreen } from "./AuthScreens";
import { errorMessage } from "./error-message";
import { extensionDeps as deps } from "./extension-deps";
import { VaultScreen } from "./VaultScreen";

// The popup's root: which screen shows. It opens fresh every time the toolbar button is clicked,
// reads where the extension stands (session.ts), and closes when it loses focus.

type Screen = { status: "starting" } | { status: "choosingServer" } | ExtensionState;

function Vault({ state, onLocked, onLoggedOut }: { state: Extract<ExtensionState, { status: "unlocked" }>; onLocked: () => void; onLoggedOut: (next: ExtensionState) => void }) {
  const [entries, setEntries] = useState<VaultEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<ActivePage | null>(null);

  useEffect(() => {
    void readActivePage().then(setPage);
    loadLogins(deps, state).then(setEntries, async (caught) => {
      // The session ended elsewhere (loadLogins forgot it here too): back to the login screen.
      const now = await readState(deps);
      if (now.status !== "unlocked") return onLoggedOut(now);
      setError(errorMessage(caught));
    });
  }, [state, onLoggedOut]);

  return (
    <VaultScreen
      entries={entries}
      error={error}
      page={page}
      onLock={() => void lock(deps).then(onLocked)}
      onLogOut={() => void logOut(deps, state.serverUrl).then(onLoggedOut)}
    />
  );
}

export function App() {
  const [screen, setScreen] = useState<Screen>({ status: "starting" });
  const refresh = useCallback(() => void readState(deps).then(setScreen), []);

  useEffect(refresh, [refresh]);

  switch (screen.status) {
    case "starting":
      return null;
    case "noServer":
    case "choosingServer":
      return <ServerScreen onChosen={(url) => chooseServer(deps, url).then(refresh)} />;
    case "loggedOut":
      return (
        <LoginScreen
          serverUrl={screen.serverUrl}
          onLogIn={async (email, password) => setScreen(await logIn(deps, screen.serverUrl, email, password))}
          onChangeServer={() => setScreen({ status: "choosingServer" })}
        />
      );
    case "locked":
      return (
        <UnlockScreen
          email={screen.account.user.email}
          onUnlock={async (password) => setScreen(await unlock(deps, screen, password))}
          onLogOut={() => void logOut(deps, screen.serverUrl).then(setScreen)}
        />
      );
    case "unlocked":
      return <Vault state={screen} onLocked={refresh} onLoggedOut={setScreen} />;
  }
}
