import { answersLikePass1 } from "@pass1/core";
import { parseServerAddress } from "@pass1/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { errorMessage } from "./error-message";
import { t } from "./i18n";
import { Button, Field, Notice } from "./ui";

// The screens before the vault opens: choosing the server, logging in, unlocking.

function Screen({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <main className="grid gap-3 p-4">
      <p className="text-[13px] font-bold text-accent">pass1</p>
      <h1 className="text-lg font-semibold">{title}</h1>
      {intro ? <p className="text-[13px] text-muted">{intro}</p> : null}
      {children}
    </main>
  );
}

/** An error whose message is already written for the person, so it's shown as it is. */
class ShownError extends Error {}

/** Runs a form's submit with a busy state and an error line. */
function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof ShownError ? caught.message : errorMessage(caught));
      setBusy(false);
    }
  }
  return { busy, error, submit };
}

/**
 * The server, chosen first. The browser asks the person to allow pass1 to reach that one address;
 * the extension has no access to any site until then.
 */
export function ServerScreen({ onChosen }: { onChosen: (url: string) => Promise<void> }) {
  const [address, setAddress] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    const parsed = parseServerAddress(address);
    if (!("url" in parsed)) throw new ShownError(parsed.problem === "notUrl" ? t("server.notUrl") : t("server.notHttps"));
    const { protocol, hostname } = new URL(parsed.url);
    // Asked straight away: the browser only shows its prompt while the click is still fresh.
    const origins = [`${protocol}//${hostname}/*`];
    if (!(await chrome.permissions.request({ origins }))) throw new ShownError(t("extension.noPermission"));
    if (!(await answersLikePass1(parsed.url))) {
      await chrome.permissions.remove({ origins });
      throw new ShownError(t("server.noAnswer"));
    }
    await onChosen(parsed.url);
  });

  return (
    <Screen title={t("server.title")} intro={t("extension.serverIntro")}>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t("server.address")} placeholder="pass1.example.com" inputMode="url" autoFocus value={address} onChange={(event) => setAddress(event.target.value)} />
        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" disabled={busy || !address.trim()}>{busy ? t("server.checking") : t("server.use")}</Button>
      </form>
    </Screen>
  );
}

export function LoginScreen({ serverUrl, onLogIn, onChangeServer }: { serverUrl: string; onLogIn: (email: string, password: string) => Promise<void>; onChangeServer: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(() => onLogIn(email.trim(), password));

  return (
    <Screen title={t("login.title")} intro={t("login.subtitle")}>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t("common.email")} type="email" autoComplete="username" autoFocus value={email} onChange={(event) => setEmail(event.target.value)} />
        <Field label={t("common.masterPassword")} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" disabled={busy || !email || !password}>{busy ? t("common.unlockingVault") : t("common.logIn")}</Button>
        {busy ? <p className="text-xs text-muted">{t("common.slowOnPurpose")}</p> : null}
      </form>
      {/* Always visible, so nobody logs in to a server they didn't mean to. */}
      <p className="text-xs text-muted">
        {t("server.current", { host: new URL(serverUrl).host })} ·{" "}
        <button type="button" className="cursor-pointer font-medium text-accent" onClick={onChangeServer}>{t("server.change")}</button>
      </p>
    </Screen>
  );
}

export function UnlockScreen({ email, onUnlock, onLogOut }: { email: string; onUnlock: (password: string) => Promise<void>; onLogOut: () => void }) {
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(() => onUnlock(password));

  return (
    <Screen title={t("unlock.title")} intro={email}>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t("common.masterPassword")} type="password" autoComplete="current-password" autoFocus value={password} onChange={(event) => setPassword(event.target.value)} />
        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" disabled={busy || !password}>{busy ? t("common.unlockingVault") : t("unlock.submit")}</Button>
        {busy ? <p className="text-xs text-muted">{t("common.slowOnPurpose")}</p> : null}
      </form>
      <p className="text-xs text-muted">
        {t("unlock.notYou")}{" "}
        <button type="button" className="cursor-pointer font-medium text-accent" onClick={onLogOut}>{t("common.logOut")}</button>
      </p>
    </Screen>
  );
}
