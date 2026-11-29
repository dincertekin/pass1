import { useEffect, useState, type ReactNode } from "react";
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

export function LoginScreen({ cryptoReady, serverUrl, onLogIn, onChangeServer }: {
  cryptoReady: boolean;
  serverUrl: string;
  onLogIn: (email: string, password: string) => Promise<void>;
  onChangeServer: () => void;
}) {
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
        <>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${serverUrl}/register`)} style={styles.footer}>
            <Text style={{ color: color("muted") }}>
              {t("login.newHere")} <Text style={{ color: color("accent"), fontWeight: "600" }}>{t("login.createAccount")}</Text>
            </Text>
          </Pressable>
          {/* Always visible, so nobody logs in to a server they didn't mean to. */}
          <Pressable accessibilityRole="button" onPress={onChangeServer} style={styles.footer}>
            <Text style={{ color: color("muted") }}>
              {t("server.current", { host: new URL(serverUrl).host })} · <Text style={{ color: color("accent"), fontWeight: "600" }}>{t("server.change")}</Text>
            </Text>
          </Pressable>
        </>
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

/** Unlocking with Face ID or Touch ID, when it's on. `unlock` resolves false when it turned itself off. */
export type BiometricOption = { label: string; unlock: () => Promise<boolean> };

export function UnlockScreen({ email, cryptoReady, biometric, onUnlock, onLogOut }: {
  email: string;
  cryptoReady: boolean;
  biometric: BiometricOption | null;
  onUnlock: (password: string) => Promise<void>;
  onLogOut: () => void;
}) {
  const color = useColors();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [biometricGone, setBiometricGone] = useState(false);
  const [askedOnce, setAskedOnce] = useState(false);

  async function unlockWithBiometrics() {
    if (!biometric) return;
    setError(null);
    try {
      if (!(await biometric.unlock())) setBiometricGone(true);
    } catch {
      // Cancelled: the master password field is right there.
    }
  }

  // Ask once by itself when the screen appears and the crypto checks have passed.
  useEffect(() => {
    if (!biometric || !cryptoReady || askedOnce) return;
    setAskedOnce(true);
    void unlockWithBiometrics();
  }, [biometric, cryptoReady, askedOnce]);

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
      {biometricGone ? <Notice tone="warning">{t("biometrics.turnedOff")}</Notice> : null}
      {biometric && !biometricGone ? (
        <Button title={biometric.label} disabled={!cryptoReady} onPress={() => void unlockWithBiometrics()} />
      ) : null}
      <Field label={t("common.masterPassword")} secureTextEntry textContentType="password" autoFocus={!biometric} value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} />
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
