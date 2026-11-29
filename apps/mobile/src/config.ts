import { Platform } from "react-native";
import appConfig from "../app.json";

// Settings fixed when the app is built. EXPO_PUBLIC_PASS1_SERVER_URL is read at build time.
// During development the simulator reaches the API on this Mac at localhost:3000 (iOS allows
// plain HTTP only for local networking). Any other server must use HTTPS.

const DEVELOPMENT_SERVER = "http://localhost:3000";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** Output: the server's address, e.g. "https://pass1.example.com", or null when it's missing or unsafe. */
function readServerUrl(): string | null {
  const configured = process.env.EXPO_PUBLIC_PASS1_SERVER_URL ?? (__DEV__ ? DEVELOPMENT_SERVER : null);
  if (!configured) return null;
  try {
    const url = new URL(configured);
    const isSafe = url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
    return isSafe ? url.origin : null;
  } catch {
    return null;
  }
}

export const SERVER_URL = readServerUrl();
export const APP_VERSION = appConfig.expo.version;
export const PLATFORM = Platform.OS === "android" ? "android" : "ios";
// iOS doesn't tell apps the name someone gave their phone, so devices show by kind.
export const DEVICE_NAME = Platform.OS === "android" ? "Android phone" : Platform.OS === "ios" && Platform.isPad ? "iPad" : "iPhone";
