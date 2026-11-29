import { describeUserAgent } from "@pass1/core";
import type { SessionInfo } from "@pass1/shared";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { errorMessage } from "../error-message";
import { t } from "../i18n";
import { BackButton, Button, Notice } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";

// Everywhere this account is logged in, like the web's Devices tab, with a way to log each
// other device out. This phone can't log itself out here; that's Log out in Settings.

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function DevicesScreen({ load, onLogOutDevice, onLogOutOthers, onBack }: {
  load: () => Promise<SessionInfo[]>;
  onLogOutDevice: (sessionId: string) => Promise<void>;
  onLogOutOthers: () => Promise<void>;
  onBack: () => void;
}) {
  const color = useColors();
  const [devices, setDevices] = useState<SessionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setDevices(await load());
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [load]);

  useEffect(() => void refresh(), [refresh]);

  async function run(action: () => Promise<void>) {
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const others = devices?.filter((device) => !device.current) ?? [];

  return (
    <ScrollView style={{ backgroundColor: color("bg") }} contentContainerStyle={styles.content}>
      <BackButton onPress={onBack} />
      <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{t("settings.tabDevices")}</Text>
      {error ? <Notice>{error}</Notice> : null}
      {devices === null && !error ? <Text style={{ color: color("muted") }}>{t("common.loading")}</Text> : null}
      {devices && devices.length > 0 ? (
        <View style={[styles.card, { backgroundColor: color("surface"), borderColor: color("border") }]}>
          {devices.map((device, index) => (
            <View key={device.id} style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color("border") }]}>
              <View style={styles.rowText}>
                {/* Apps name their device ("Ada's iPhone"); browsers are described from their User-Agent. */}
                <Text style={{ color: color("text"), fontSize: 16, fontWeight: "500" }}>{device.deviceName ?? describeUserAgent(device.userAgent, t)}</Text>
                <Text style={{ color: color("muted"), fontSize: 13 }}>
                  {device.current ? t("devices.thisDevice") : t("devices.lastActive", { date: DATE_FORMAT.format(device.lastUsedAt) })}
                </Text>
              </View>
              {device.current ? null : (
                <Text accessibilityRole="button" onPress={() => void run(() => onLogOutDevice(device.id))} style={{ color: color("danger"), fontWeight: "600" }}>
                  {t("common.logOut")}
                </Text>
              )}
            </View>
          ))}
        </View>
      ) : null}
      {others.length > 1 ? <Button title={t("devices.logOutOthers")} variant="secondary" onPress={() => void run(onLogOutOthers)} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 56, gap: 16 },
  title: { fontSize: 28, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: RADIUS.lg },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowText: { flex: 1, gap: 2 },
});
