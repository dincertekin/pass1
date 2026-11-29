import { displayName, safeHref, type VaultEntry } from "@pass1/core";
import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { t } from "../i18n";
import { Notice } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";

// One item's details. The password stays hidden until asked for.
// TODO: copying a password, with the clipboard cleared after a while like the web
// (lib/clipboard.ts). React Native has no clipboard of its own; it needs expo-clipboard.

function Row({ label, value, mono, action }: { label: string; value: string; mono?: boolean; action?: { label: string; onPress: () => void } }) {
  const color = useColors();
  return (
    <View style={[styles.row, { borderColor: color("border") }]}>
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: color("muted") }]}>{label.toUpperCase()}</Text>
        <Text selectable={false} style={[styles.value, { color: color("text") }, mono && styles.mono]}>{value}</Text>
      </View>
      {action ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={styles.action}>
          <Text style={{ color: color("accent"), fontWeight: "600" }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ItemScreen({ entry, onBack }: { entry: VaultEntry; onBack: () => void }) {
  const color = useColors();
  const [revealed, setRevealed] = useState(false);
  const { item } = entry;
  const href = safeHref(item?.url);

  return (
    <ScrollView style={{ backgroundColor: color("bg") }} contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}>
        <Text style={{ color: color("accent"), fontSize: 17 }}>‹ {t("common.back")}</Text>
      </Pressable>
      <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{displayName(entry) ?? t("item.unreadable")}</Text>
      {!item ? (
        <Notice>{t("item.undecryptable")}</Notice>
      ) : (
        <View style={[styles.card, { backgroundColor: color("surface"), borderColor: color("border") }]}>
          {item.username ? <Row label={t("item.username")} value={item.username} /> : null}
          <Row
            label={t("item.password")}
            value={revealed ? item.password : "•".repeat(12)}
            mono
            action={{ label: revealed ? t("item.hidePassword") : t("item.showPassword"), onPress: () => setRevealed((shown) => !shown) }}
          />
          {item.url ? <Row label={t("item.website")} value={item.url} action={href ? { label: t("item.openWebsite"), onPress: () => void Linking.openURL(href) } : undefined} /> : null}
        </View>
      )}
      {item?.notes ? (
        <View style={styles.notes}>
          <Text style={[styles.label, { color: color("muted") }]}>{t("item.notes").toUpperCase()}</Text>
          <Text style={{ color: color("text"), fontSize: 15 }}>{item.notes}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 56, gap: 16 },
  back: { alignSelf: "flex-start", paddingVertical: 6 },
  title: { fontSize: 28, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: RADIUS.lg },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 11, fontWeight: "600", letterSpacing: 0.5 },
  value: { fontSize: 16 },
  mono: { fontFamily: "Menlo" },
  action: { paddingHorizontal: 8, paddingVertical: 6 },
  notes: { gap: 4 },
});
