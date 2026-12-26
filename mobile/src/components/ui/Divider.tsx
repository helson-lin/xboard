import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { SPACE } from '../../design/tokens';
import type { Palette } from '../../theme';

export type DividerVariant = 'subtle' | 'default';
export type DividerInset = 'none' | 'content' | 'leadingDot' | 'leadingIcon';

const INSET_MAP: Record<DividerInset, { marginLeft: number; marginRight: number }> = {
  none: { marginLeft: 0, marginRight: 0 },
  content: { marginLeft: SPACE.lg, marginRight: SPACE.lg },
  leadingDot: { marginLeft: 20, marginRight: 0 },
  leadingIcon: { marginLeft: 44, marginRight: 0 },
};

/** Unified hairline divider with semantic insets for grouped lists and sections. */
export function Divider({
  palette,
  variant = 'subtle',
  inset = 'none',
  style,
}: {
  palette: Palette;
  variant?: DividerVariant;
  inset?: DividerInset;
  style?: StyleProp<ViewStyle>;
}) {
  const { marginLeft, marginRight } = INSET_MAP[inset];
  return (
    <View
      pointerEvents="none"
      style={[
        {
          height: StyleSheet.hairlineWidth,
          backgroundColor:
            variant === 'default' ? palette.divider : palette.dividerSubtle,
          marginLeft,
          marginRight,
        },
        style,
      ]}
    />
  );
}
