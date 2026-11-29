// The rules for a pass1 server's address, shared by the desktop and phone apps.
// HTTPS is required except for this computer itself during development: the session token and
// every vault change travel over this connection.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type ServerAddressProblem = "notUrl" | "notHttps";

/**
 * Checks a server address someone typed or configured.
 * Input: e.g. "pass1.example.com" or "https://pass1.example.com/". Output: { url: "https://pass1.example.com" },
 * or the problem. An address without a scheme gets https://; paths and trailing slashes are dropped.
 */
export function parseServerAddress(input: string): { url: string } | { problem: ServerAddressProblem } {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { problem: "notUrl" };
  }
  if (!url.hostname || url.username || url.password) return { problem: "notUrl" };
  const isLocalDevelopment = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !isLocalDevelopment) return { problem: "notHttps" };
  return { url: url.origin };
}
