import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { errorMessage } from "../error-message";
import { t } from "../i18n";
import { Button, Field, Notice } from "../ui/controls";
import { useColors } from "../ui/theme";

// Logging in and unlocking share one layout: a title, the master password, a button.
// `cryptoReady` is false until this device's crypto passed every conformance check.

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const color = useColors();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { backgroundColor: color("bg") }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.logo, { color: color("accent") }]}>pass1</Text>
        <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{title}</Text>
        {subtitle ? <Text style={{ color: color("muted") }}>{subtitle}</Text> : null}
        <View style={styles.form}>{children}</View>
        {footer}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SlowOnPurpose() {
  const color = useColors();
  return <Text style={[styles.small, { color: color("muted") }]}>{t("common.slowOnPurpose")}</Text>;
}

export function LoginScreen({ cryptoReady, serverUrl, onLogIn }: { cryptoReady: boolean; serverUrl: string; onLogIn: (email: string, password: string) => Promise<void> }) {
  const color = useColors();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onLogIn(email.trim(), password);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={t("login.title")}
      subtitle={t("login.subtitle")}
      footer={
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${serverUrl}/register`)} style={styles.footer}>
          <Text style={{ color: color("muted") }}>
            {t("login.newHere")} <Text style={{ color: color("accent"), fontWeight: "600" }}>{t("login.createAccount")}</Text>
          </Text>
        </Pressable>
      }
    >
      {error ? <Notice>{error}</Notice> : null}
      <Field label={t("common.email")} keyboardType="email-address" textContentType="username" autoComplete="email" value={email} onChangeText={setEmail} />
      <Field label={t("common.masterPassword")} secureTextEntry textContentType="password" value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} />
      <Button title={busy ? t("common.unlockingVault") : t("common.logIn")} busy={busy} disabled={!cryptoReady || !email || !password} onPress={() => void submit()} />
      {!cryptoReady ? <Text style={[styles.small, { color: color("muted") }]}>{t("mobile.checkingCrypto")}</Text> : busy ? <SlowOnPurpose /> : null}
    </AuthLayout>
  );
}

export function UnlockScreen({ email, cryptoReady, onUnlock, onLogOut }: { email: string; cryptoReady: boolean; onUnlock: (password: string) => Promise<void>; onLogOut: () => void }) {
  const color = useColors();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onUnlock(password);
    } catch (caught) {
      setError(errorMessage(caught));
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={t("unlock.title")}
      subtitle={email}
      footer={
        <Pressable accessibilityRole="button" onPress={onLogOut} style={styles.footer}>
          <Text style={{ color: color("muted") }}>
            {t("unlock.notYou")} <Text style={{ color: color("accent"), fontWeight: "600" }}>{t("common.logOut")}</Text>
          </Text>
        </Pressable>
      }
    >
      {error ? <Notice>{error}</Notice> : null}
      <Field label={t("common.masterPassword")} secureTextEntry textContentType="password" autoFocus value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} />
      <Button title={busy ? t("common.unlockingVault") : t("unlock.submit")} busy={busy} disabled={!cryptoReady || !password} onPress={() => void submit()} />
      {!cryptoReady ? <Text style={[styles.small, { color: color("muted") }]}>{t("mobile.checkingCrypto")}</Text> : busy ? <SlowOnPurpose /> : null}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, paddingTop: 96, gap: 8 },
  logo: { fontSize: 17, fontWeight: "800", marginBottom: 12 },
  title: { fontSize: 28, fontWeight: "700" },
  form: { gap: 16, marginTop: 24 },
  small: { fontSize: 13, textAlign: "center" },
  footer: { marginTop: 24, alignItems: "center", padding: 8 },
});
