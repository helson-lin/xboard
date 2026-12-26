import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

/** Standardized loading, error, and empty state view. */
export function EmptyState({
  palette,
  loading = false,
  icon,
  title,
  subtitle,
  primaryAction,
  secondaryAction,
}: {
  palette: Palette;
  loading?: boolean;
  icon?: IconName;
  title?: string;
  subtitle?: string;
  primaryAction?: { label: string; onPress: () => void };
  secondaryAction?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.root}>
      {loading ? (
        <ActivityIndicator size="large" color={palette.text} />
      ) : icon ? (
        <Icon name={icon} size={38} color={palette.subtle} strokeWidth={1.5} />
      ) : null}

      {title ? (
        <Text style={[TYPE.headline, styles.title, { color: palette.text }]}>
          {title}
        </Text>
      ) : null}

      {subtitle ? (
        <Text style={[TYPE.subhead, styles.subtitle, { color: palette.muted }]}>
          {subtitle}
        </Text>
      ) : null}

      {primaryAction || secondaryAction ? (
        <View style={styles.actions}>
          {primaryAction ? (
            <Button
              label={primaryAction.label}
              onPress={primaryAction.onPress}
              palette={palette}
              variant="primary"
            />
          ) : null}
          {secondaryAction ? (
            <Button
              label={secondaryAction.label}
              onPress={secondaryAction.onPress}
              palette={palette}
              variant="secondary"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACE.xxxl,
    gap: 10,
  },
  title: {
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACE.xs,
  },
});
