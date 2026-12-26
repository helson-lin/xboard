import {
  ActivityIndicator,
  type StyleProp,
  StyleSheet,
  Text,
  type ViewStyle,
} from 'react-native';

import {
  CONTROL_HEIGHT,
  RADIUS,
  SHADOW,
  SPACE,
  TYPE,
} from '../../design/tokens';
import type { Palette } from '../../theme';
import { Icon, type IconName } from './Icon';
import { ScalePressable } from './ScalePressable';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'destructiveSoft';
export type ButtonSize = 'sm' | 'md' | 'lg';

const HEIGHT_MAP: Record<ButtonSize, number> = {
  sm: CONTROL_HEIGHT.sm,
  md: CONTROL_HEIGHT.md,
  lg: CONTROL_HEIGHT.lg,
};

const PAD_MAP: Record<ButtonSize, number> = {
  sm: 13,
  md: 18,
  lg: 22,
};

/**
 * Standardized pill action button matching the floating Liquid Glass capsule geometry.
 */
export function Button({
  label,
  onPress,
  palette,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  flex = false,
  fullWidth = false,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  palette: Palette;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  flex?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const height = HEIGHT_MAP[size];
  const paddingHorizontal = PAD_MAP[size];
  const isDisabled = disabled || loading;

  const bg =
    variant === 'primary'
      ? palette.primary
      : variant === 'secondary'
        ? palette.btnSecondary
        : variant === 'destructiveSoft'
          ? palette.dangerSoft
          : 'transparent';

  const fg =
    variant === 'primary'
      ? palette.primaryFg
      : variant === 'ghost'
        ? palette.muted
        : variant === 'destructiveSoft'
          ? palette.danger
          : palette.text;

  const borderStyle: ViewStyle =
    variant === 'secondary'
      ? {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: palette.btnSecondaryBorder,
          borderTopColor: palette.btnSecondaryTopBorder,
        }
      : variant === 'outline'
        ? {
            borderWidth: 1,
            borderColor: palette.btnOutlineBorder,
          }
        : { borderWidth: 0 };

  const showPrimaryShadow =
    variant === 'primary' && !palette.isDark && !isDisabled;

  const fontWeight = variant === 'primary' ? '600' : '500';

  return (
    <ScalePressable
      onPress={onPress}
      disabled={isDisabled}
      haptic={variant === 'primary' ? 'light' : 'selection'}
      pressScale={0.96}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[flex && styles.flex, fullWidth && styles.fullWidth, style]}
      contentStyle={[
        styles.base,
        showPrimaryShadow && SHADOW.primaryBtn,
        {
          height,
          paddingHorizontal,
          backgroundColor: bg,
        },
        borderStyle,
        fullWidth && styles.fullWidth,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Icon name={icon} size={size === 'sm' ? 14 : 16} color={fg} />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          size === 'sm' ? TYPE.subhead : TYPE.callout,
          { color: fg, fontWeight },
        ]}
      >
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  fullWidth: {
    width: '100%',
  },
  base: {
    borderRadius: RADIUS.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.xs,
  },
});
