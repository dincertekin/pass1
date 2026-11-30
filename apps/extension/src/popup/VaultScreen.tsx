import { hostOf, isLoginForPage, matchesQuery, sortByName, type VaultEntry } from "@pass1/core";
import type { VaultItem } from "@pass1/crypto";
import { useMemo, useState } from "react";
import { fillActivePage, fillRefusal, FILL_REFUSAL, type ActivePage, type FillRefusal } from "./active-tab";
import { t } from "./i18n";
import { Button, Notice } from "./ui";

// The vault once unlocked: the logins for the page first, then everything, with search.
// Fill works only for the page's own website; Copy works anywhere.

const REFUSAL_MESSAGES = {
  [FILL_REFUSAL.NOT_THIS_SITE]: "extension.notThisSite",
  [FILL_REFUSAL.NOT_HTTPS]: "extension.notHttps",
  [FILL_REFUSAL.NO_TAB]: "extension.noTab",
} as const satisfies Record<FillRefusal, string>;

type Message = { tone: "danger" | "success"; text: string } | null;

function LoginRow({ entry, page, onMessage }: { entry: VaultEntry & { item: VaultItem }; page: ActivePage | null; onMessage: (message: Message) => void }) {
  const { item } = entry;
  const refusal = fillRefusal(page, item);

  async function fill() {
    if (!page || refusal) return onMessage({ tone: "danger", text: t(REFUSAL_MESSAGES[refusal ?? FILL_REFUSAL.NO_TAB]) });
    const result = await fillActivePage(page, item);
    if (result === "filled") return window.close();
    onMessage({ tone: "danger", text: result === "noPasswordField" ? t("extension.noPasswordField") : t("extension.pageChanged") });
  }

  async function copy(value: string, what: string) {
    // TODO: clear the clipboard again after a while, like the web app. The popup closes when it
    // loses focus, which stops its timers, so this needs an offscreen document in the background.
    await navigator.clipboard.writeText(value);
    onMessage({ tone: "success", text: t("extension.copied", { what }) });
  }

  return (
    <li className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-sunken">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium">{item.name}</p>
        <p className="truncate text-xs text-muted">{item.username || hostOf(item.url) || ""}</p>
      </div>
      {item.username ? (
        <Button variant="quiet" aria-label={t("item.copyUsername")} onClick={() => void copy(item.username!, t("item.username"))}>
          {t("item.username")}
        </Button>
      ) : null}
      <Button variant="quiet" aria-label={t("item.copyPassword")} onClick={() => void copy(item.password, t("item.password"))}>
        {t("item.password")}
      </Button>
      <Button variant={refusal ? "secondary" : "primary"} aria-label={t("extension.fillLabel", { name: item.name })} onClick={() => void fill()}>
        {t("extension.fill")}
      </Button>
    </li>
  );
}

export function VaultScreen({ entries, error, page, onLock, onLogOut }: {
  entries: VaultEntry[] | null;
  error: string | null;
  page: ActivePage | null;
  onLock: () => void;
  onLogOut: () => void;
}) {
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const readable = useMemo(() => (entries ?? []).filter((entry): entry is VaultEntry & { item: VaultItem } => entry.item !== null).sort(sortByName), [entries]);
  const found = readable.filter((entry) => matchesQuery(entry, query));
  const forPage = page && !query ? readable.filter((entry) => isLoginForPage(entry.item.url, page.url.href)) : [];

  return (
    <main className="grid gap-2 p-3">
      <header className="flex items-center gap-2">
        <p className="flex-1 text-[13px] font-bold text-accent">pass1</p>
        <Button variant="secondary" onClick={onLock}>{t("account.lockNow")}</Button>
        <Button variant="secondary" onClick={onLogOut}>{t("common.logOut")}</Button>
      </header>
      <input
        aria-label={t("list.searchLabel")}
        placeholder={t("list.search", { count: readable.length })}
        autoFocus
        className="h-9 rounded-md bg-sunken px-2.5 text-text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {error ? <Notice>{error}</Notice> : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      {entries === null && !error ? <p className="text-[13px] text-muted">{t("common.loading")}</p> : null}
      {forPage.length > 0 ? (
        <section aria-label={t("extension.forThisPage")}>
          <h2 className="px-2 text-xs font-semibold text-muted">{t("extension.forThisPage")}</h2>
          <ul>{forPage.map((entry) => <LoginRow key={entry.id} entry={entry} page={page} onMessage={setMessage} />)}</ul>
        </section>
      ) : null}
      {entries !== null ? (
        <section aria-label={t("extension.allLogins")}>
          <h2 className="px-2 text-xs font-semibold text-muted">{t("extension.allLogins")}</h2>
          {found.length === 0 ? (
            <p className="px-2 py-3 text-[13px] text-muted">{query ? t("list.noMatches", { query }) : t("list.vaultEmpty")}</p>
          ) : (
            <ul>{found.map((entry) => <LoginRow key={entry.id} entry={entry} page={page} onMessage={setMessage} />)}</ul>
          )}
        </section>
      ) : null}
    </main>
  );
}
