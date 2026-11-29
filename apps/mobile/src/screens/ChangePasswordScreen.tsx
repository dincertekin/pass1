import { MIN_MASTER_PASSWORD_SCORE, type MessageKey, type PasswordStrength } from "@pass1/core";
import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { errorMessage } from "../error-message";
import { t } from "../i18n";
import { BackButton, Button, Field, Notice } from "../ui/controls";
import { useColors, type ColorName } from "../ui/theme";
import { getStrengthChecker } from "../vault/strength";

// Changing the master password, with the web's rules (apps/web/src/settings/ChangePassword.tsx):
// the new one must be strong enough, typed twice, and different from the current one.

const LEVELS: { label: MessageKey; color: ColorName }[] = [
  { label: "strength.veryWeak", color: "danger" },
  { label: "strength.weak", color: "danger" },
  { label: "strength.fair", color: "warning" },
  { label: "strength.good", color: "success" },
  { label: "strength.strong", color: "success" },
];

/** Four bars plus a word, so strength never depends on color alone. */
function StrengthMeter({ strength }: { strength: PasswordStrength }) {
  const color = useColors();
  const level = LEVELS[strength.score]!;
  return (
    <View style={styles.meter} accessibilityLiveRegion="polite">
      <View style={styles.bars}>
        {[1, 2, 3, 4].map((bar) => (
          <View key={bar} style={[styles.bar, { backgroundColor: bar <= Math.max(strength.score, 1) ? color(level.color) : color("sunken") }]} />
        ))}
      </View>
      <Text style={{ color: color(level.color), fontWeight: "600" }}>{t(level.label)}</Text>
      {strength.warning ? <Text style={{ color: color("muted"), fontSize: 13 }}>{strength.warning}</Text> : null}
    </View>
  );
}

export function ChangePasswordScreen({ email, onChange, onBack }: { email: string; onChange: (current: string, next: string) => Promise<void>; onBack: () => void }) {
  const color = useColors();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Words the person is likely to reuse (their email, the app's name) count as easy to guess.
  const strength = useMemo(() => (next ? getStrengthChecker()(next, ["pass1", email, ...email.split("@"), current]) : null), [next, email, current]);
  const strongEnough = strength !== null && strength.score >= MIN_MASTER_PASSWORD_SCORE;
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = current.length > 0 && strongEnough && confirm === next && next !== current && !busy;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onChange(current, next);
      setDone(true);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { backgroundColor: color("bg") }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackButton onPress={onBack} />
        <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{t("settings.changePasswordTitle")}</Text>
        {done ? (
          <>
            <Notice tone="success">{t("changePassword.done")}</Notice>
            <Button title={t("common.done")} onPress={onBack} />
          </>
        ) : (
          <>
            <Text style={{ color: color("muted"), fontSize: 15 }}>{t("changePassword.intro")}</Text>
            <Field label={t("changePassword.current")} secureTextEntry textContentType="password" value={current} onChangeText={setCurrent} />
            <Field label={t("changePassword.new")} secureTextEntry textContentType="newPassword" value={next} onChangeText={setNext} />
            {strength ? <StrengthMeter strength={strength} /> : null}
            <Field label={t("changePassword.confirm")} secureTextEntry textContentType="newPassword" value={confirm} onChangeText={setConfirm} />
            {mismatch ? <Text style={{ color: color("danger") }}>{t("createVault.mismatch")}</Text> : null}
            {error ? <Notice>{error}</Notice> : null}
            <Button title={busy ? t("changePassword.changing") : t("settings.changePasswordTitle")} busy={busy} disabled={!canSubmit} onPress={() => void submit()} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 56, gap: 16, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: "700" },
  meter: { gap: 6 },
  bars: { flexDirection: "row", gap: 3 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
});
