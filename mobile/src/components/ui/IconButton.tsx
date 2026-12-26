import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { RADIUS } from '../../design/tokens';
import type { Palette } from '../../theme';
import { Icon, type IconName } from './Icon';
import { ScalePressable } from './ScalePressable';

export type IconButtonVariant = 'plain' | 'surface' | 'darkGlass';

/** Unified circular icon button with surface tint and optional indicator dot. */
export function IconButton({
  icon,
  onPress,
  palette,
  accessibilityLabel,
  size = 36,
  iconSize = 20,
  color,
  variant = 'plain',
  badgeDot = false,
  style,
}: {
  icon: IconName;
  onPress: () => void;
  palette: Palette;
  accessibilityLabel: string;
  size?: number;
  iconSize?: number;
  color?: string;
  variant?: IconButtonVariant;
  badgeDot?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const fg =
    color ?? (variant === 'darkGlass' ? '#FFFFFF' : palette.text);
  const bg =
    variant === 'darkGlass'
      ? 'rgba(0, 0, 0, 0.52)'
      : variant === 'surface'
        ? palette.btnSecondary
        : 'transparent';

  const borderStyle: ViewStyle | undefined =
    variant === 'darkGlass'
      ? styles.darkGlassBorder
      : variant === 'surface'
        ? {
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: palette.btnSecondaryBorder,
            borderTopColor: palette.btnSecondaryTopBorder,
          }
        : undefined;

  return (
    <ScalePressable
      onPress={onPress}
      hitSlop={4}
      pressScale={0.88}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={style}
      contentStyle={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius: RADIUS.full,
          backgroundColor: bg,
        },
        borderStyle,
      ]}
    >
      <Icon name={icon} size={iconSize} color={fg} />
      {badgeDot ? (
        <View style={[styles.dot, { backgroundColor: palette.info }]} />
      ) : null}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  darkGlassBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  dot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
