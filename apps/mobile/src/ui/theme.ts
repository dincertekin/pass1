import { COLORS, RADII_PX } from "@pass1/core";
import { useColorScheme } from "react-native";

// The web's design tokens (packages/core/src/design-tokens.ts), in light or dark like the system.

export type ColorName = keyof typeof COLORS;

/** Output: color("accent") for the current light or dark mode. */
export function useColors() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  return (name: ColorName) => COLORS[name][scheme];
}

export const RADIUS = RADII_PX;
