import { displayName, safeHref, type VaultEntry } from "@pass1/core";
import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { clipboard } from "../clipboard/app-clipboard";
import { t } from "../i18n";
import { Notice } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";

// One item's details. The password stays hidden until asked for; copying clears the clipboard
// again after a while (clipboard/clipboard.ts).

type RowAction = { label: string; title: string; onPress: () => void };

function Row({ label, value, mono, actions = [] }: { label: string; value: string; mono?: boolean; actions?: RowAction[] }) {
  const color = useColors();
  return (
    <View style={[styles.row, { borderColor: color("border") }]}>
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: color("muted") }]}>{label.toUpperCase()}</Text>
        <Text selectable={false} style={[styles.value, { color: color("text") }, mono && styles.mono]}>{value}</Text>
      </View>
      {actions.map((action) => (
        <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={styles.action}>
          <Text style={{ color: color("accent"), fontWeight: "600" }}>{action.title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ItemScreen({ entry, onBack, onEdit, onTrash }: { entry: VaultEntry; onBack: () => void; onEdit: () => void; onTrash: () => void }) {
  const color = useColors();
  const [revealed, setRevealed] = useState(false);
  const { item } = entry;
  const href = safeHref(item?.url);

  return (
    <ScrollView style={{ backgroundColor: color("bg") }} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}>
          <Text style={{ color: color("accent"), fontSize: 17 }}>‹ {t("common.back")}</Text>
        </Pressable>
        {item ? (
          <Pressable accessibilityRole="button" onPress={onEdit} style={styles.back}>
            <Text style={{ color: color("accent"), fontSize: 17, fontWeight: "600" }}>{t("common.edit")}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{displayName(entry) ?? t("item.unreadable")}</Text>
      {!item ? (
        <Notice>{t("item.undecryptable")}</Notice>
      ) : (
        <View style={[styles.card, { backgroundColor: color("surface"), borderColor: color("border") }]}>
          {item.username ? (
            <Row
              label={t("item.username")}
              value={item.username}
              actions={[{ label: t("item.copyUsername"), title: t("mobile.copy"), onPress: () => void clipboard.copy(item.username!, t("item.username")) }]}
            />
          ) : null}
          <Row
            label={t("item.password")}
            value={revealed ? item.password : "•".repeat(12)}
            mono
            actions={[
              { label: revealed ? t("item.hidePassword") : t("item.showPassword"), title: revealed ? t("mobile.hide") : t("mobile.show"), onPress: () => setRevealed((shown) => !shown) },
              { label: t("item.copyPassword"), title: t("mobile.copy"), onPress: () => void clipboard.copy(item.password, t("item.password")) },
            ]}
          />
          {item.url ? (
            <Row label={t("item.website")} value={item.url} actions={href ? [{ label: t("item.openWebsite"), title: t("mobile.open"), onPress: () => void Linking.openURL(href) }] : []} />
          ) : null}
        </View>
      )}
      {item?.notes ? (
        <View style={styles.notes}>
          <Text style={[styles.label, { color: color("muted") }]}>{t("item.notes").toUpperCase()}</Text>
          <Text style={{ color: color("text"), fontSize: 15 }}>{item.notes}</Text>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" onPress={onTrash} style={styles.trash}>
        <Text style={{ color: color("danger"), fontWeight: "600" }}>{t("item.moveToTrash")}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 56, gap: 16 },
  topBar: { flexDirection: "row", justifyContent: "space-between" },
  back: { paddingVertical: 6 },
  trash: { alignSelf: "center", padding: 12, marginTop: 8 },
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
