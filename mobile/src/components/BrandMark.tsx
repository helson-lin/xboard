import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Palette } from '../theme';

export type BrandMarkVariant = 'solid' | 'subtle' | 'bare';

/**
 * Architectural interlocking XBoard emblem, matching the Web XBoardLogo SVG.
 */
export function BrandMark({
  size = 24,
  palette,
  circle = false,
  variant = 'solid',
}: {
  size?: number;
  palette: Palette;
  circle?: boolean;
  variant?: BrandMarkVariant;
}) {
  const radius = circle ? size / 2 : Math.round(size * 0.28);
  const iconSize =
    variant === 'bare'
      ? size
      : Math.round(size * (circle ? 0.5 : 0.6));

  const fg = variant === 'solid' ? palette.primaryFg : palette.text;
  const containerStyle =
    variant === 'solid'
      ? { backgroundColor: palette.primary }
      : variant === 'subtle'
        ? {
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.hairline,
          }
        : undefined;

  return (
    <View
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
        containerStyle,
      ]}
    >
      <Svg width={iconSize} height={iconSize} viewBox="0 0 64 64" fill="none">
        <Path d="M9 6H23L55 58H41L9 6Z" fill={fg} />
        <Path
          d="M42 6H55L43.25 25.09L36.75 14.53L42 6Z"
          fill={fg}
          fillOpacity={0.45}
        />
        <Path d="M22 58H9L20.75 38.91L27.25 49.47L22 58Z" fill={fg} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
