import { useMemo } from "react";
import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PRODUCT_NAME } from "@getpaseo/protocol/brand";
import type { Theme } from "@/styles/theme";

// Paseo's file and component names, with the D:GPT logo in them. Keeping the names leaves every
// screen that shows the logo as it is in Paseo.

export interface PaseoLogoProps {
  size?: number;
  /** Draws the whole logo in one color. By default it has its own three. */
  color?: string;
}

export interface PaseoLockupProps {
  height?: number;
  color?: string;
}

interface LogoColors {
  green: string;
  blue: string;
  amber: string;
}

// The logo of dgpt-cli (`docs/images/dgpt-logo.svg`), a D of square pixels followed by a colon.
const GREEN_PATH = "M134 176H358V288H246V400H134ZM358 288H470V400H358Z";
const BLUE_PATH = "M134 400H246V512H358V624H134ZM358 400H470V512H358Z";
const AMBER_PATH = "M554 232H666V344H554ZM554 456H666V568H554Z";
const VIEW_BOX = "64 64 672 672";
/** The empty space at the left of the logo, as a share of its size. */
export const LOGO_LEFT_INSET = (134 - 64) / 672;

const ON_DARK: LogoColors = { green: "#2EB886", blue: "#4F9ED4", amber: "#EAB65D" };
const ON_LIGHT: LogoColors = { green: "#167E5C", blue: "#1E6AA6", amber: "#A86C0E" };

function LogoMark({ size, colors }: { size: number; colors: LogoColors }) {
  return (
    <Svg width={size} height={size} viewBox={VIEW_BOX} fill="none">
      <Path d={GREEN_PATH} fill={colors.green} />
      <Path d={BLUE_PATH} fill={colors.blue} />
      <Path d={AMBER_PATH} fill={colors.amber} />
    </Svg>
  );
}

const ThemedLogoMark = withUnistyles(LogoMark);
const themedColors = (theme: Theme) => ({
  colors: theme.colorScheme === "dark" ? ON_DARK : ON_LIGHT,
});

export function PaseoLogo({ size = 64, color }: PaseoLogoProps) {
  const singleColor = useMemo(
    () => (color === undefined ? undefined : { green: color, blue: color, amber: color }),
    [color],
  );
  if (singleColor) return <LogoMark size={size} colors={singleColor} />;
  return <ThemedLogoMark size={size} uniProps={themedColors} />;
}

/** The logo and the product name beside it. */
export function PaseoLockup({ height = 22, color }: PaseoLockupProps) {
  return (
    <View style={styles.lockup}>
      <PaseoLogo size={height} color={color} />
      <Text style={[styles.name, { fontSize: height * 0.8 }, color ? { color } : null]}>
        {PRODUCT_NAME}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  lockup: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
}));
