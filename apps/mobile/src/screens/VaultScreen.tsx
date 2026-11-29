import { displayName, hasIssue, hostOf, inSection, matchesQuery, SECTION_MESSAGES, sortByName, tileColor, TILE_COLOR_VALUES, type ItemHealth, type MessageKey, type Section, type VaultEntry } from "@pass1/core";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from "react-native";
import { t } from "../i18n";
import { Notice } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";

// The vault: search, the sections (all, favorites, password health, trash) and the list of
// items in the chosen one. Tapping an item opens it.

const SECTIONS: Section[] = ["all", "favorites", "health", "trash"];

const EMPTY_MESSAGES: Record<Section, MessageKey> = {
  all: "list.vaultEmpty",
  favorites: "list.noFavorites",
  health: "list.nothingToFix",
  trash: "list.trashEmpty",
};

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

/** The list's second line: in the health section, what's wrong; elsewhere, the website or username. */
function subtitle(entry: VaultEntry, section: Section, health: ItemHealth | undefined): string {
  if (section === "health" && health) {
    const problems = [health.strength === "weak" ? t("strength.weak") : null, health.reusedWith.length > 0 ? t("health.reused") : null];
    return problems.filter(Boolean).join(" · ");
  }
  return hostOf(entry.item?.url) ?? entry.item?.username ?? "";
}

function SectionPicker({ section, onChange }: { section: Section; onChange: (section: Section) => void }) {
  const color = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={styles.sectionsBar} contentContainerStyle={styles.sections}>
      {SECTIONS.map((option) => {
        const selected = option === section;
        return (
          <Pressable
            key={option}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option)}
            style={[styles.sectionChip, { backgroundColor: selected ? color("accent-soft") : color("sunken"), borderColor: selected ? color("accent-line") : "transparent" }]}
          >
            <Text style={{ color: selected ? color("accent") : color("text"), fontWeight: selected ? "700" : "500", fontSize: 14 }}>{t(SECTION_MESSAGES[option])}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function VaultScreen({ entries, health, error, offline, pendingCount, refreshing, onRefresh, onOpen, onNew, onSettings, onLock }: {
  entries: VaultEntry[] | null;
  health: Map<string, ItemHealth>;
  error: string | null;
  /** The server couldn't be reached, so the list is the copy on this phone. */
  offline: boolean;
  /** Changes made here that haven't reached the server yet. */
  pendingCount: number;
  refreshing: boolean;
  onRefresh: () => void;
  onOpen: (entry: VaultEntry) => void;
  onNew: () => void;
  onSettings: () => void;
  onLock: () => void;
}) {
  const color = useColors();
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<Section>("all");
  const visible = useMemo(
    () => (entries ?? []).filter((entry) => inSection(entry, section, hasIssue(health.get(entry.id))) && matchesQuery(entry, query)).sort(sortByName),
    [entries, health, section, query],
  );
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
      <SectionPicker section={section} onChange={setSection} />
      {error ? <View style={styles.error}><Notice>{error}</Notice></View> : null}
      {offline && !error ? <View style={styles.error}><Notice tone="warning">{t("mobile.offline")}</Notice></View> : null}
      {pendingCount > 0 ? <View style={styles.error}><Notice tone="warning">{t("mobile.pendingChanges", { count: pendingCount })}</Notice></View> : null}
      <FlatList
        data={visible}
        keyExtractor={(entry) => entry.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          entries === null ? undefined : <Text style={[styles.empty, { color: color("muted") }]}>{query ? t("list.noMatches", { query }) : t(EMPTY_MESSAGES[section])}</Text>
        }
        renderItem={({ item: entry }) => (
          <Pressable accessibilityRole="button" onPress={() => onOpen(entry)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: color("sunken") }]}>
            <Tile entry={entry} />
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={[styles.name, { color: color("text") }]}>
                {displayName(entry) ?? t("item.unreadable")}
                {entry.item?.favorite ? <Text style={{ color: color("warning") }}>{" ★"}</Text> : null}
              </Text>
              <Text numberOfLines={1} style={{ color: section === "health" ? color("warning") : color("muted") }}>{subtitle(entry, section, health.get(entry.id))}</Text>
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
  sectionsBar: { flexGrow: 0 },
  sections: { gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  sectionChip: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  list: { paddingHorizontal: 12, paddingBottom: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderRadius: RADIUS.lg },
  tile: { width: 40, height: 40, borderRadius: RADIUS.lg, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: "600" },
  empty: { textAlign: "center", marginTop: 48, fontSize: 15 },
});
