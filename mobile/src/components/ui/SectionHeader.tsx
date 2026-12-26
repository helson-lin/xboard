import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';

/** Standardized muted section title with optional right-aligned action. */
export function SectionHeader({
  title,
  palette,
  right,
}: {
  title: string;
  palette: Palette;
  right?: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <Text style={[TYPE.caption, styles.title, { color: palette.muted }]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
  },
  title: {
    fontWeight: '600',
  },
});
