import type { MessageKey } from "@pass1/core";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { t } from "../i18n";
import { Button, Notice } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";

// The phone's settings: biometric unlock and logging out. Biometric unlock is off by default and
// its hint says plainly what it changes: whoever can unlock this phone with their face can open pass1.

export const BIOMETRIC_LABELS: Record<"faceID" | "touchID" | "opticID", MessageKey> = {
  faceID: "biometrics.unlockWithFaceID",
  touchID: "biometrics.unlockWithTouchID",
  opticID: "biometrics.unlockWithOpticID",
};

export function SettingsScreen({ biometricKind, biometricOn, onBiometricChange, onLogOut, onBack }: {
  biometricKind: keyof typeof BIOMETRIC_LABELS | null;
  biometricOn: boolean;
  onBiometricChange: (on: boolean) => Promise<void>;
  onLogOut: () => void;
  onBack: () => void;
}) {
  const color = useColors();
  const [on, setOn] = useState(biometricOn);
  const [error, setError] = useState<string | null>(null);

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
      <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}>
        <Text style={{ color: color("accent"), fontSize: 17 }}>‹ {t("common.back")}</Text>
      </Pressable>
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
      <Button title={t("common.logOut")} variant="secondary" onPress={onLogOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 56, gap: 16 },
  back: { alignSelf: "flex-start", paddingVertical: 6 },
  title: { fontSize: 28, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: RADIUS.lg, padding: 16, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { fontSize: 16, fontWeight: "500", flex: 1 },
});
