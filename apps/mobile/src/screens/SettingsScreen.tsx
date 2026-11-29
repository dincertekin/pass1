import type { MessageKey } from "@pass1/core";
import type { SessionInfo } from "@pass1/shared";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { t } from "../i18n";
import { BackButton, Button, Notice } from "../ui/controls";
import { ChangePasswordScreen } from "./ChangePasswordScreen";
import { DevicesScreen } from "./DevicesScreen";
import { RADIUS, useColors } from "../ui/theme";

// The phone's settings: biometric unlock, the master password, devices and logging out. Biometric unlock is off by default and
// its hint says plainly what it changes: whoever can unlock this phone with their face can open pass1.

export const BIOMETRIC_LABELS: Record<"faceID" | "touchID" | "opticID", MessageKey> = {
  faceID: "biometrics.unlockWithFaceID",
  touchID: "biometrics.unlockWithTouchID",
  opticID: "biometrics.unlockWithOpticID",
};

/** A row that opens another page, with a hint under its name. */
function LinkRow({ label, hint, onPress }: { label: string; hint?: string; onPress: () => void }) {
  const color = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [styles.card, { backgroundColor: pressed ? color("sunken") : color("surface"), borderColor: color("border") }]}>
      <View style={styles.row}>
        <Text style={[styles.label, { color: color("text") }]}>{label}</Text>
        <Text style={{ color: color("muted"), fontSize: 20 }}>›</Text>
      </View>
      {hint ? <Text style={{ color: color("muted"), fontSize: 13 }}>{hint}</Text> : null}
    </Pressable>
  );
}

export function SettingsScreen({ email, biometricKind, biometricOn, onBiometricChange, onChangePassword, devices, onLogOut, onBack }: {
  email: string;
  biometricKind: keyof typeof BIOMETRIC_LABELS | null;
  biometricOn: boolean;
  onBiometricChange: (on: boolean) => Promise<void>;
  onChangePassword: (current: string, next: string) => Promise<void>;
  devices: { load: () => Promise<SessionInfo[]>; logOut: (sessionId: string) => Promise<void>; logOutOthers: () => Promise<void> };
  onLogOut: () => void;
  onBack: () => void;
}) {
  const color = useColors();
  const [on, setOn] = useState(biometricOn);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<"settings" | "password" | "devices">("settings");

  if (page === "password") return <ChangePasswordScreen email={email} onChange={onChangePassword} onBack={() => setPage("settings")} />;
  if (page === "devices") {
    return <DevicesScreen load={devices.load} onLogOutDevice={devices.logOut} onLogOutOthers={devices.logOutOthers} onBack={() => setPage("settings")} />;
  }

  async function change(next: boolean) {
    setError(null);
    try {
      await onBiometricChange(next);
      setOn(next);
    } catch {
      setError(t("common.somethingWentWrong"));
    }
  }

  return (
    <ScrollView style={{ backgroundColor: color("bg") }} contentContainerStyle={styles.content}>
      <BackButton onPress={onBack} />
      <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{t("account.settings")}</Text>
      {error ? <Notice>{error}</Notice> : null}
      {biometricKind ? (
        <View style={[styles.card, { backgroundColor: color("surface"), borderColor: color("border") }]}>
          <View style={styles.row}>
            <Text style={[styles.label, { color: color("text") }]}>{t(BIOMETRIC_LABELS[biometricKind])}</Text>
            <Switch accessibilityLabel={t(BIOMETRIC_LABELS[biometricKind])} value={on} onValueChange={(next) => void change(next)} trackColor={{ true: color("accent") }} />
          </View>
          <Text style={{ color: color("muted"), fontSize: 13 }}>{t("biometrics.hint")}</Text>
        </View>
      ) : null}
      <LinkRow label={t("settings.changePasswordTitle")} hint={t("settings.masterPasswordHint")} onPress={() => setPage("password")} />
      <LinkRow label={t("settings.tabDevices")} onPress={() => setPage("devices")} />
      <Button title={t("common.logOut")} variant="secondary" onPress={onLogOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 56, gap: 16 },
  title: { fontSize: 28, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: RADIUS.lg, padding: 16, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { fontSize: 16, fontWeight: "500", flex: 1 },
});
