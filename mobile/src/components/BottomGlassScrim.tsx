import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import type { Palette } from '../theme';

/**
 * Soft bottom gradient scrim that cushions scrolling artwork behind
 * the floating Apple Liquid Glass navigation bar without killing refraction.
 */
export function BottomGlassScrim({
  palette,
  height,
}: {
  palette: Palette;
  height: number;
}) {
  const colors = palette.isDark
    ? (['rgba(16, 16, 16, 0)', 'rgba(16, 16, 16, 0.72)'] as const)
    : (['rgba(255, 255, 255, 0)', 'rgba(255, 255, 255, 0.72)'] as const);

  return (
    <LinearGradient
      pointerEvents="none"
      colors={colors}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={[styles.scrim, { height }]}
    />
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
});
