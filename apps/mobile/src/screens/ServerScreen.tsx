import { parseServerAddress } from "@pass1/shared";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from "react-native";
import { t } from "../i18n";
import { answersLikePass1 } from "../server/server-health";
import { BackButton, Button, Field, Notice } from "../ui/controls";
import { useColors } from "../ui/theme";

// Choosing the pass1 server. A fake server can't read a vault, but it could collect the key that
// logs in to the real one and delete the vault there. So the screen says who can do what, a
// server other than the one the app was built for needs a second yes, and only an address that
// answers like a pass1 server is accepted.

/** Input: an address like "https://pass1.example.com". Output: "pass1.example.com". */
function hostOf(url: string): string {
  return new URL(url).host;
}

export function ServerScreen({ current, builtIn, onChosen, onBack }: {
  /** The server in use, shown to start from. */
  current: string | null;
  /** The server this app was built for, or null. */
  builtIn: string | null;
  onChosen: (url: string) => void;
  /** Null at first start, when there's nothing to go back to. */
  onBack: (() => void) | null;
}) {
  const color = useColors();
  const [address, setAddress] = useState(current ? hostOf(current) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(url: string) {
    setBusy(true);
    const isPass1 = await answersLikePass1(url);
    setBusy(false);
    if (isPass1) onChosen(url);
    else setError(t("server.noAnswer"));
  }

  function submit() {
    setError(null);
    const parsed = parseServerAddress(address);
    if (!("url" in parsed)) {
      setError(parsed.problem === "notUrl" ? t("server.notUrl") : t("server.notHttps"));
      return;
    }
    const { url } = parsed;
    if (!builtIn || url === builtIn) {
      void check(url);
      return;
    }
    Alert.alert(t("server.confirmOtherTitle"), t("server.confirmOtherMessage", { host: hostOf(url) }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("server.use"), onPress: () => void check(url) },
    ]);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { backgroundColor: color("bg") }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {onBack ? <BackButton onPress={onBack} /> : null}
        <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{t("server.title")}</Text>
        <Text style={{ color: color("muted"), fontSize: 15 }}>{t("server.intro")}</Text>
        <Field
          label={t("server.address")}
          placeholder="pass1.example.com"
          keyboardType="url"
          textContentType="URL"
          returnKeyType="go"
          value={address}
          onChangeText={setAddress}
          onSubmitEditing={submit}
        />
        {error ? <Notice>{error}</Notice> : null}
        <Button title={busy ? t("server.checking") : t("server.use")} busy={busy} disabled={!address.trim()} onPress={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 72, gap: 16 },
  title: { fontSize: 28, fontWeight: "700" },
});
