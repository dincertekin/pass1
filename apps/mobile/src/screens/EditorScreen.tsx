import { itemFromForm, type VaultEntry } from "@pass1/core";
import type { VaultItem } from "@pass1/crypto";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { errorMessage } from "../error-message";
import { t } from "../i18n";
import { isConflict } from "../session/vault-sync";
import { Button, Field, Notice } from "../ui/controls";
import { useColors } from "../ui/theme";
import { GeneratorPanel } from "./GeneratorPanel";

// Adding a new item (entry is null) or editing one. Saving goes through session.saveItem: the
// item is encrypted on the phone, and an edit based on an old version is refused, not overwritten.

export function EditorScreen({ entry, onSave, onCancel, onReload }: {
  entry: VaultEntry | null;
  onSave: (item: VaultItem) => Promise<void>;
  onCancel: () => void;
  onReload: () => void;
}) {
  const color = useColors();
  const existing = entry?.item;
  const [name, setName] = useState(existing?.name ?? "");
  const [username, setUsername] = useState(existing?.username ?? "");
  const [password, setPassword] = useState(existing?.password ?? "");
  const [url, setUrl] = useState(existing?.url ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [revealed, setRevealed] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean } | null>(null);

  // Shown at once, so the person sees what they're saving and can copy it into a sign-up form.
  function fillGenerated(value: string) {
    setPassword(value);
    setRevealed(true);
    setGeneratorOpen(false);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(itemFromForm({ name, username, password, url, notes, favorite: existing?.favorite }));
    } catch (caught) {
      setError({ message: errorMessage(caught), conflict: isConflict(caught) });
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { backgroundColor: color("bg") }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{entry ? t("editor.editItem") : t("editor.newItem")}</Text>
        {error ? (
          <View style={styles.error}>
            <Notice>{error.message}</Notice>
            {/* Reloading throws away this edit, so it stays the person's choice. */}
            {error.conflict ? <Button title={t("editor.reload")} variant="secondary" onPress={onReload} /> : null}
          </View>
        ) : null}
        <Field label={t("item.name")} placeholder={t("editor.namePlaceholder")} autoCapitalize="words" value={name} onChangeText={setName} />
        <Field label={t("item.username")} textContentType="username" value={username} onChangeText={setUsername} />
        <View>
          <Field label={t("item.password")} secureTextEntry={!revealed} textContentType="newPassword" value={password} onChangeText={setPassword} />
          <Pressable accessibilityRole="button" accessibilityLabel={revealed ? t("item.hidePassword") : t("item.showPassword")} onPress={() => setRevealed((shown) => !shown)} style={styles.reveal}>
            <Text style={{ color: color("accent"), fontWeight: "600" }}>{revealed ? t("mobile.hide") : t("mobile.show")}</Text>
          </Pressable>
        </View>
        {generatorOpen ? (
          <GeneratorPanel onUse={fillGenerated} />
        ) : (
          <Button title={t("generator.generate")} variant="secondary" onPress={() => setGeneratorOpen(true)} />
        )}
        <Field label={t("item.website")} keyboardType="url" textContentType="URL" value={url} onChangeText={setUrl} />
        <Field label={t("item.notes")} multiline value={notes} onChangeText={setNotes} style={[styles.notes, { color: color("text"), backgroundColor: color("surface"), borderColor: color("border-strong") }]} />
        <Button title={busy ? t("editor.saving") : t("common.save")} busy={busy} disabled={!name.trim() || !password} onPress={() => void save()} />
        <Button title={t("common.cancel")} variant="secondary" disabled={busy} onPress={onCancel} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 64, gap: 16, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: "700" },
  error: { gap: 8 },
  reveal: { position: "absolute", right: 12, bottom: 12 },
  notes: { minHeight: 96, borderWidth: 1, borderRadius: 6, padding: 12, fontSize: 16, textAlignVertical: "top" },
});
