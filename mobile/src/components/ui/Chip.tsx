import { StyleSheet, Text, View } from 'react-native';

import { MONO_FONT, RADIUS, SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';
import { Icon, type IconName } from './Icon';
import { ScalePressable } from './ScalePressable';

/** Unified borderless-at-rest rounded-square chip for tags, filters, presets, and sorts. */
export function Chip({
  label,
  onPress,
  palette,
  selected = false,
  selectedTone = 'solid',
  tone = 'default',
  size = 'md',
  dotColor,
  count,
  mono = false,
  trailingIcon,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  palette: Palette;
  selected?: boolean;
  selectedTone?: 'solid' | 'outline';
  tone?: 'default' | 'muted';
  size?: 'sm' | 'md';
  dotColor?: string | null;
  count?: number;
  mono?: boolean;
  trailingIcon?: IconName;
  accessibilityLabel?: string;
}) {
  const height = size === 'sm' ? 24 : 32;
  const paddingHorizontal = size === 'sm' ? SPACE.sm : SPACE.md;

  const isSolidSelected = selected && selectedTone === 'solid';
  const isOutlineSelected = selected && selectedTone === 'outline';

  const bg = isSolidSelected
    ? palette.primary
    : isOutlineSelected
      ? palette.chipSelectedSoft
      : tone === 'muted'
        ? palette.chipMutedBg
        : palette.chipBg;

  const borderColor = isSolidSelected
    ? palette.primary
    : isOutlineSelected
      ? palette.chipSelectedBorder
      : 'transparent';

  const fg = isSolidSelected
    ? palette.primaryFg
    : tone === 'muted' && !selected
      ? palette.muted
      : palette.text;

  const countColor = isSolidSelected ? palette.primaryFg : palette.subtle;
  const dotBg = dotColor
    ? isSolidSelected
      ? palette.primaryFg
      : dotColor
    : undefined;

  return (
    <ScalePressable
      onPress={onPress}
      disabled={!onPress}
      pressScale={0.95}
      haptic="selection"
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={onPress ? { selected } : undefined}
      contentStyle={[
        styles.chip,
        {
          height,
          paddingHorizontal,
          backgroundColor: bg,
          borderColor,
          borderWidth: 1,
        },
      ]}
    >
      {dotBg ? <View style={[styles.dot, { backgroundColor: dotBg }]} /> : null}
      <Text
        numberOfLines={1}
        style={[
          size === 'sm' ? TYPE.micro : TYPE.subhead,
          mono && MONO_FONT,
          {
            color: fg,
            fontWeight: selected ? '600' : '500',
          },
        ]}
      >
        {label}
      </Text>
      {typeof count === 'number' ? (
        <Text
          style={[
            TYPE.micro,
            MONO_FONT,
            { color: countColor, opacity: isSolidSelected ? 0.78 : 1 },
          ]}
        >
          {count}
        </Text>
      ) : null}
      {trailingIcon ? (
        <Icon
          name={trailingIcon}
          size={12}
          color={isSolidSelected ? palette.primaryFg : palette.muted}
        />
      ) : null}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: RADIUS.md,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
