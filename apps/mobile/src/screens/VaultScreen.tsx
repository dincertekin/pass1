import { displayName, hostOf, inSection, matchesQuery, sortByName, tileColor, TILE_COLOR_VALUES, type VaultEntry } from "@pass1/core";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, useColorScheme, View } from "react-native";
import { t } from "../i18n";
import { Notice } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";

// The vault: search and the list of items (not the trash). Tapping one opens it.

function Tile({ entry }: { entry: VaultEntry }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const color = useColors();
  const name = displayName(entry);
  if (!name) {
    return <View style={[styles.tile, { backgroundColor: color("danger-soft") }]}><Text style={{ color: color("danger"), fontWeight: "700" }}>!</Text></View>;
  }
  const tile = TILE_COLOR_VALUES[tileColor(name)];
  return (
    <View style={[styles.tile, { backgroundColor: tile.background[scheme] }]}>
      <Text style={{ color: tile.text[scheme], fontWeight: "700", fontSize: 17 }}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function VaultScreen({ entries, error, offline, refreshing, onRefresh, onOpen, onNew, onSettings, onLock }: {
  entries: VaultEntry[] | null;
  error: string | null;
  /** The server couldn't be reached, so the list is the copy on this phone. */
  offline: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onOpen: (entry: VaultEntry) => void;
  onNew: () => void;
  onSettings: () => void;
  onLock: () => void;
}) {
  const color = useColors();
  const [query, setQuery] = useState("");
  const visible = useMemo(() => (entries ?? []).filter((entry) => inSection(entry, "all") && matchesQuery(entry, query)).sort(sortByName), [entries, query]);
  const total = (entries ?? []).filter((entry) => inSection(entry, "all")).length;

  return (
    <View style={[styles.screen, { backgroundColor: color("bg") }]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: color("text") }]}>{t("nav.vault")}</Text>
        <View style={styles.headerButtons}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("account.settings")} onPress={onSettings} style={[styles.lock, { backgroundColor: color("sunken") }]}>
            <Text style={{ color: color("text"), fontWeight: "600" }}>{t("account.settings")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t("account.lockNow")} onPress={onLock} style={[styles.lock, { backgroundColor: color("sunken") }]}>
            <Text style={{ color: color("text"), fontWeight: "600" }}>{t("account.lockNow")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t("list.newItem")} onPress={onNew} style={[styles.lock, { backgroundColor: color("accent") }]}>
            <Text style={{ color: color("on-accent"), fontWeight: "700" }}>+ {t("list.new")}</Text>
          </Pressable>
        </View>
      </View>
      <TextInput
        placeholder={t("list.search", { count: total })}
        accessibilityLabel={t("list.searchLabel")}
        placeholderTextColor={color("muted")}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        value={query}
        onChangeText={setQuery}
        style={[styles.search, { backgroundColor: color("sunken"), color: color("text") }]}
      />
      {error ? <View style={styles.error}><Notice>{error}</Notice></View> : null}
      {offline && !error ? <View style={styles.error}><Notice tone="warning">{t("mobile.offline")}</Notice></View> : null}
      <FlatList
        data={visible}
        keyExtractor={(entry) => entry.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          entries === null ? undefined : <Text style={[styles.empty, { color: color("muted") }]}>{query ? t("list.noMatches", { query }) : t("list.vaultEmpty")}</Text>
        }
        renderItem={({ item: entry }) => (
          <Pressable accessibilityRole="button" onPress={() => onOpen(entry)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: color("sunken") }]}>
            <Tile entry={entry} />
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={[styles.name, { color: color("text") }]}>{displayName(entry) ?? t("item.unreadable")}</Text>
              <Text numberOfLines={1} style={{ color: color("muted") }}>{hostOf(entry.item?.url) ?? entry.item?.username ?? ""}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 64 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  title: { fontSize: 32, fontWeight: "700" },
  headerButtons: { flexDirection: "row", gap: 8 },
  lock: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  search: { marginHorizontal: 20, marginTop: 14, marginBottom: 6, height: 44, borderRadius: RADIUS.lg, paddingHorizontal: 12, fontSize: 16 },
  error: { paddingHorizontal: 20, paddingVertical: 6 },
  list: { paddingHorizontal: 12, paddingBottom: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderRadius: RADIUS.lg },
  tile: { width: 40, height: 40, borderRadius: RADIUS.lg, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: "600" },
  empty: { textAlign: "center", marginTop: 48, fontSize: 15 },
});
