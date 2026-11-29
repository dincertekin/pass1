import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t } from "../i18n";
import { RADIUS, useColors } from "../ui/theme";
import { clipboard } from "./app-clipboard";
import type { ClipboardState } from "./clipboard";

// "Password copied · clears in 23s" at the bottom of the screen, like the web's notice.
const TICK_MS = 1000;
const CLEARED_NOTICE_MS = 2500;

export function ClipboardNotice() {
  const color = useColors();
  const [state, setState] = useState<ClipboardState>(clipboard.getState());
  const [now, setNow] = useState(Date.now());

  useEffect(() => clipboard.subscribe(setState), []);
  useEffect(() => {
    if (state.status === "counting") {
      const timer = setInterval(() => setNow(Date.now()), TICK_MS);
      return () => clearInterval(timer);
    }
    if (state.status === "cleared") {
      const timer = setTimeout(() => setState({ status: "idle" }), CLEARED_NOTICE_MS);
      return () => clearTimeout(timer);
    }
  }, [state]);

  if (state.status === "idle") return null;
  const seconds = state.status === "counting" ? Math.max(0, Math.ceil((state.clearsAt - now) / TICK_MS)) : 0;

  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: color("text") }]}>
      <Text style={[styles.text, { color: color("bg") }]}>
        {state.status === "counting" ? t("clipboard.copied", { what: state.label, seconds }) : t("clipboard.cleared")}
      </Text>
      {state.status === "counting" ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t("clipboard.clearNowLabel")} onPress={() => void clipboard.clearNow()} hitSlop={8}>
          <Text style={[styles.text, styles.action, { color: color("bg") }]}>{t("clipboard.clearNow")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { position: "absolute", left: 16, right: 16, bottom: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: RADIUS.lg },
  text: { fontSize: 14 },
  action: { fontWeight: "700", textDecorationLine: "underline" },
});
