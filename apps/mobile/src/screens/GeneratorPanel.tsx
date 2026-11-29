import { PASSPHRASE_SEPARATORS, PASSPHRASE_WORDS, PASSWORD_LENGTH, type PassphraseOptions, type PasswordOptions } from "@pass1/crypto";
import { passphraseEntropyBits, passwordEntropyBits } from "@pass1/crypto/generator";
import type { MessageKey } from "@pass1/core";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { generator } from "../crypto/generator";
import { t } from "../i18n";
import { Button } from "../ui/controls";
import { RADIUS, useColors } from "../ui/theme";
import { useGeneratorSettings } from "../vault/generator-settings";

// The password generator inside the editor, with the web's settings (apps/web/src/vault/
// PasswordGenerator.tsx). The randomness comes from the phone (crypto/generator.ts).

// The web's slider also stops at 64: longer passwords are rarely accepted by sites.
const LONGEST_OFFERED_PASSWORD = 64;
// At or above 80 bits a password is out of reach for any realistic attack on one password.
const STRONG_BITS = 80;
const FAIR_BITS = 60;

const SEPARATOR_MESSAGES: Record<PassphraseOptions["separator"], MessageKey> = {
  "-": "generator.hyphen",
  " ": "generator.space",
  ".": "generator.period",
  _: "generator.underscore",
};

const CHARACTER_KINDS = [
  { key: "uppercase", label: "A–Z" },
  { key: "lowercase", label: "a–z" },
  { key: "digits", label: "0–9" },
  { key: "symbols", label: "!@#$%" },
] as const;

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const color = useColors();
  const step = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  return (
    <View style={styles.line} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => step(event.nativeEvent.actionName === "increment" ? 1 : -1)}>
      <Text style={{ color: color("text"), fontSize: 15 }}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable accessibilityElementsHidden onPress={() => step(-1)} disabled={value <= min} style={[styles.stepButton, { backgroundColor: color("sunken") }]}>
          <Text style={[styles.stepSign, { color: color("text") }]}>−</Text>
        </Pressable>
        <Text style={[styles.stepValue, { color: color("text") }]}>{value}</Text>
        <Pressable accessibilityElementsHidden onPress={() => step(1)} disabled={value >= max} style={[styles.stepButton, { backgroundColor: color("sunken") }]}>
          <Text style={[styles.stepSign, { color: color("text") }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Toggle({ label, value, disabled, onChange }: { label: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  const color = useColors();
  return (
    <View style={styles.line}>
      <Text style={{ color: color("text"), fontSize: 15, opacity: disabled ? 0.6 : 1 }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: color("accent") }} />
    </View>
  );
}

export function GeneratorPanel({ onUse }: { onUse: (value: string) => void }) {
  const color = useColors();
  const [settings, update] = useGeneratorSettings();
  const [value, setValue] = useState("");

  function regenerate() {
    if (!settings) return;
    const { generatorKind, passwordOptions, passphraseOptions } = settings;
    setValue(generatorKind === "password" ? generator.generatePassword(passwordOptions) : generator.generatePassphrase(passphraseOptions));
  }
  // A new value whenever the settings change; they're replaced on every change.
  useEffect(regenerate, [settings]);
  if (!settings) return null;

  const { generatorKind: kind, passwordOptions, passphraseOptions } = settings;
  const bits = kind === "password" ? passwordEntropyBits(passwordOptions) : passphraseEntropyBits(passphraseOptions);
  const setPassword = (change: Partial<PasswordOptions>) => update({ passwordOptions: { ...passwordOptions, ...change } });
  const setPassphrase = (change: Partial<PassphraseOptions>) => update({ passphraseOptions: { ...passphraseOptions, ...change } });
  // At least one kind of character must stay on, so its switch can't be turned off.
  const enabledKinds = CHARACTER_KINDS.filter(({ key }) => passwordOptions[key]);

  return (
    <View style={[styles.panel, { backgroundColor: color("surface"), borderColor: color("border") }]}>
      <View accessibilityRole="tablist" style={[styles.kinds, { backgroundColor: color("sunken") }]}>
        {(["password", "passphrase"] as const).map((option) => (
          <Pressable key={option} accessibilityRole="tab" accessibilityState={{ selected: kind === option }} onPress={() => update({ generatorKind: option })}
            style={[styles.kind, kind === option && { backgroundColor: color("surface") }]}>
            <Text style={{ color: kind === option ? color("text") : color("muted"), fontWeight: kind === option ? "600" : "400" }}>
              {option === "password" ? t("generator.kindPassword") : t("generator.kindPassphrase")}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text selectable={false} accessibilityLiveRegion="polite" style={[styles.value, { color: color("text"), backgroundColor: color("sunken") }]}>{value}</Text>
      <View style={styles.line}>
        <Text style={{ color: bits >= STRONG_BITS ? color("success") : bits >= FAIR_BITS ? color("warning") : color("danger") }}>
          {bits >= STRONG_BITS ? t("strength.strong") : bits >= FAIR_BITS ? t("strength.fair") : t("strength.weak")} · {t("generator.entropy", { bits: Math.round(bits) })}
        </Text>
        <Pressable accessibilityRole="button" onPress={regenerate}>
          <Text style={{ color: color("accent"), fontWeight: "600" }}>{t("generator.another")}</Text>
        </Pressable>
      </View>

      {kind === "password" ? (
        <>
          <Stepper label={t("generator.length")} value={passwordOptions.length} min={PASSWORD_LENGTH.min} max={LONGEST_OFFERED_PASSWORD} onChange={(length) => setPassword({ length })} />
          {CHARACTER_KINDS.map(({ key, label }) => (
            <Toggle key={key} label={label} value={passwordOptions[key]} disabled={enabledKinds.length === 1 && passwordOptions[key]} onChange={(on) => setPassword({ [key]: on })} />
          ))}
          <Toggle label={t("generator.avoidLookAlikes")} value={passwordOptions.avoidAmbiguous} onChange={(avoidAmbiguous) => setPassword({ avoidAmbiguous })} />
        </>
      ) : (
        <>
          <Stepper label={t("generator.words")} value={passphraseOptions.words} min={PASSPHRASE_WORDS.min} max={PASSPHRASE_WORDS.max} onChange={(words) => setPassphrase({ words })} />
          <Text style={{ color: color("text"), fontSize: 15 }}>{t("generator.separator")}</Text>
          <View style={styles.separators}>
            {PASSPHRASE_SEPARATORS.map((separator) => {
              const selected = separator === passphraseOptions.separator;
              return (
                <Pressable key={separator} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => setPassphrase({ separator })}
                  style={[styles.separator, { backgroundColor: selected ? color("accent-soft") : color("sunken"), borderColor: selected ? color("accent-line") : "transparent" }]}>
                  <Text style={{ color: selected ? color("accent") : color("text") }}>{t(SEPARATOR_MESSAGES[separator])}</Text>
                </Pressable>
              );
            })}
          </View>
          <Toggle label={t("generator.capitalize")} value={passphraseOptions.capitalize} onChange={(capitalize) => setPassphrase({ capitalize })} />
          <Toggle label={t("generator.addNumber")} value={passphraseOptions.includeNumber} onChange={(includeNumber) => setPassphrase({ includeNumber })} />
        </>
      )}

      <Button title={kind === "password" ? t("generator.usePassword") : t("generator.usePassphrase")} disabled={!value} onPress={() => onUse(value)} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: RADIUS.lg, padding: 14, gap: 12 },
  kinds: { flexDirection: "row", borderRadius: RADIUS.md, padding: 2 },
  kind: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: RADIUS.sm },
  value: { fontFamily: "Menlo", fontSize: 15, padding: 12, borderRadius: RADIUS.md, minHeight: 48 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepButton: { width: 36, height: 32, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center" },
  stepSign: { fontSize: 18, fontWeight: "600" },
  stepValue: { fontFamily: "Menlo", fontSize: 16, minWidth: 28, textAlign: "center" },
  separators: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  separator: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
