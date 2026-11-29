import { parseServerAddress } from "@pass1/shared";
import { Platform } from "react-native";
import appConfig from "../app.json";

// Settings fixed when the app is built. EXPO_PUBLIC_PASS1_SERVER_URL is read at build time and is
// the server the app starts with; people can choose another (server/server-choice.ts). During
// development the simulator reaches the API on this Mac at localhost:3000 (iOS allows plain HTTP
// only for local networking). Any other server must use HTTPS.

const DEVELOPMENT_SERVER = "http://localhost:3000";

/** Output: the server's address, e.g. "https://pass1.example.com", or null when it's missing or unsafe. */
function readBuiltInServer(): string | null {
  const configured = process.env.EXPO_PUBLIC_PASS1_SERVER_URL ?? (__DEV__ ? DEVELOPMENT_SERVER : null);
  if (!configured) return null;
  const parsed = parseServerAddress(configured);
  return "url" in parsed ? parsed.url : null;
}

/** The server this build was made for, or null for a build that asks at first start. */
export const BUILT_IN_SERVER_URL = readBuiltInServer();
export const APP_VERSION = appConfig.expo.version;
export const PLATFORM = Platform.OS === "android" ? "android" : "ios";
// iOS doesn't tell apps the name someone gave their phone, so devices show by kind.
export const DEVICE_NAME = Platform.OS === "android" ? "Android phone" : Platform.OS === "ios" && Platform.isPad ? "iPad" : "iPhone";
