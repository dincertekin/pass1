import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { RADIUS, useColors } from "./theme";

// The few controls the screens share: a labeled field, a button, a message box.

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const color = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: color("text") }]}>{label}</Text>
      <TextInput
        placeholderTextColor={color("muted")}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: color("text"), backgroundColor: color("surface"), borderColor: color("border-strong") }, style]}
        accessibilityLabel={label}
        {...props}
      />
    </View>
  );
}

export function Button({ title, onPress, disabled, busy, variant = "primary" }: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: "primary" | "secondary";
}) {
  const color = useColors();
  const isPrimary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? { backgroundColor: color("accent") } : { borderColor: color("border-strong"), borderWidth: 1, backgroundColor: color("surface") },
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {busy ? <ActivityIndicator color={isPrimary ? color("on-accent") : color("text")} /> : null}
      <Text style={[styles.buttonText, { color: isPrimary ? color("on-accent") : color("text") }]}>{title}</Text>
    </Pressable>
  );
}

export function Notice({ tone = "danger", children }: { tone?: "danger" | "warning"; children: ReactNode }) {
  const color = useColors();
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: color(`${tone}-soft`), borderColor: color(`${tone}-line`) }]}>
      <Text style={{ color: color("text") }}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: "500" },
  input: { height: 48, borderWidth: 1, borderRadius: RADIUS.md, paddingHorizontal: 12, fontSize: 16 },
  button: { minHeight: 50, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, paddingHorizontal: 16 },
  buttonText: { fontSize: 16, fontWeight: "600" },
  notice: { borderWidth: 1, borderRadius: RADIUS.md, padding: 12 },
});
