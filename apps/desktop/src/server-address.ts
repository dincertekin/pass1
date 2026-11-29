// Which pass1 server this desktop app talks to.
//
// From the PASS1_SERVER_URL environment variable, or { "serverUrl": "https://..." } in
// server.json in the app's data folder. During development (not packaged) it defaults to the
// API on localhost. HTTPS is required except for localhost: the token and every vault change
// travel over this connection.
// TODO: a screen to choose the server, like the phone's (apps/mobile/src/screens/ServerScreen.tsx),
// which already handles the phishing risk: it says what a server's operator can do, asks twice
// for a server the app wasn't built for, and only accepts one that answers like pass1.

import { parseServerAddress } from "@pass1/shared";
import { app } from "electron";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const DEVELOPMENT_SERVER = "http://localhost:3000";

/** Output: the server's address without a trailing slash, e.g. "https://pass1.example.com", or an error to show. */
export function readServerAddress(): { url: string } | { error: string } {
  const configured = process.env.PASS1_SERVER_URL ?? readConfigFile() ?? (app.isPackaged ? null : DEVELOPMENT_SERVER);
  if (!configured) {
    return { error: `Set the pass1 server's address in ${configFilePath()}, like {"serverUrl": "https://pass1.example.com"}.` };
  }
  // The rules are shared with the phone app (packages/shared/src/server-address.ts).
  const parsed = parseServerAddress(configured);
  if ("url" in parsed) return parsed;
  return parsed.problem === "notUrl"
    ? { error: `The server address "${configured}" isn't a URL.` }
    : { error: `The server address must start with https:// (got ${configured}).` };
}

function configFilePath() {
  return join(app.getPath("userData"), "server.json");
}

function readConfigFile(): string | null {
  try {
    const parsed = JSON.parse(readFileSync(configFilePath(), "utf8")) as { serverUrl?: unknown };
    return typeof parsed.serverUrl === "string" ? parsed.serverUrl : null;
  } catch {
    return null;
  }
}
