import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { MOTION, RADIUS, SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';

/** Spring-animated floating status toast pill with optional color swatch dot. */
export function ToastBanner({
  message,
  colorDot,
  palette,
  top,
}: {
  message: string | null;
  colorDot?: string | null;
  palette: Palette;
  top: number;
}) {
  const [rendered, setRendered] = useState<{
    message: string;
    colorDot?: string | null;
  } | null>(message ? { message, colorDot } : null);
  const progress = useRef(new Animated.Value(0)).current;
  const tokenRef = useRef(0);

  useEffect(() => {
    const token = (tokenRef.current += 1);
    if (message) {
      setRendered({ message, colorDot });
      progress.setValue(0);
      Animated.spring(progress, {
        toValue: 1,
        ...MOTION.spring.toast,
        useNativeDriver: MOTION.nativeDriver,
      }).start();
    } else if (rendered) {
      Animated.timing(progress, {
        toValue: 0,
        duration: MOTION.duration.fast,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: MOTION.nativeDriver,
      }).start(({ finished }) => {
        if (finished && tokenRef.current === token) {
          setRendered(null);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, colorDot, progress]);

  if (!rendered) return null;

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-12, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1],
  });

  return (
    <View pointerEvents="none" style={[styles.wrap, { top }]}>
      <Animated.View
        style={[
          styles.pill,
          {
            backgroundColor: palette.primary,
            opacity: progress,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        {rendered.colorDot ? (
          <View
            style={[
              styles.dot,
              {
                backgroundColor: rendered.colorDot,
                borderColor: palette.isDark
                  ? 'rgba(0, 0, 0, 0.25)'
                  : 'rgba(255, 255, 255, 0.45)',
              },
            ]}
          />
        ) : null}
        <Text style={[TYPE.caption, styles.text, { color: palette.primaryFg }]}>
          {rendered.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 60,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xs + 1,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.full,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
  },
  text: {
    fontWeight: '600',
  },
});
