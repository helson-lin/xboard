import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { MOTION } from '../../design/tokens';
import type { Palette } from '../../theme';

// Singleton ref-counted sweep progress (0 -> 1) so every skeleton on screen
// glides its left-to-right light wave in synchronized 60fps unison.
let sharedSweep: Animated.Value | null = null;
let sharedSweepAnim: Animated.CompositeAnimation | null = null;
let sweepSubscribers = 0;

function acquireSharedSweep(): Animated.Value {
  if (!sharedSweep) {
    sharedSweep = new Animated.Value(0);
  }
  sweepSubscribers += 1;
  if (sweepSubscribers === 1) {
    sharedSweep.setValue(0);
    sharedSweepAnim = Animated.loop(
      Animated.timing(sharedSweep, {
        toValue: 1,
        duration: 1450,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: MOTION.nativeDriver,
      }),
    );
    sharedSweepAnim.start();
  }
  return sharedSweep;
}

function releaseSharedSweep(): void {
  sweepSubscribers = Math.max(0, sweepSubscribers - 1);
  if (sweepSubscribers === 0 && sharedSweepAnim) {
    sharedSweepAnim.stop();
    sharedSweepAnim = null;
  }
}

/**
 * Directional left-to-right light-wave skeleton block (Vercel / Linear / Apple
 * style). Clipped cleanly to the container's borderRadius with zero layout shift.
 */
export function ShimmerSurface({
  palette,
  darkBackdrop = false,
  tone = 'default',
  style,
}: {
  palette: Palette;
  darkBackdrop?: boolean;
  tone?: 'default' | 'subtle';
  style?: StyleProp<ViewStyle>;
}) {
  const [width, setWidth] = useState(220);
  const [sweep, setSweep] = useState<Animated.Value | null>(null);

  useEffect(() => {
    const val = acquireSharedSweep();
    setSweep(val);
    return () => {
      releaseSharedSweep();
    };
  }, []);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 4 && Math.abs(w - width) > 2) {
      setWidth(w);
    }
  };

  const isDark = darkBackdrop || palette.isDark;
  const baseBg = isDark
    ? tone === 'subtle'
      ? 'rgba(255, 255, 255, 0.045)'
      : 'rgba(255, 255, 255, 0.068)'
    : tone === 'subtle'
      ? '#F4F5F7'
      : '#EFEFF2';

  const sheenColors = isDark
    ? ([
        'rgba(255, 255, 255, 0)',
        'rgba(255, 255, 255, 0.03)',
        'rgba(255, 255, 255, 0.08)',
        'rgba(255, 255, 255, 0.03)',
        'rgba(255, 255, 255, 0)',
      ] as const)
    : ([
        'rgba(255, 255, 255, 0)',
        'rgba(255, 255, 255, 0.28)',
        'rgba(255, 255, 255, 0.82)',
        'rgba(255, 255, 255, 0.28)',
        'rgba(255, 255, 255, 0)',
      ] as const);

  const bandW = Math.max(96, Math.round(width * 0.85));
  const translateX = sweep
    ? sweep.interpolate({
        inputRange: [0, 1],
        outputRange: [-bandW, width + bandW * 0.15],
      })
    : 0;

  return (
    <View
      pointerEvents="none"
      onLayout={handleLayout}
      style={[styles.base, { backgroundColor: baseBg }, style]}
    >
      {sweep ? (
        <Animated.View
          style={[
            styles.sheenWrap,
            {
              width: bandW,
              transform: [{ translateX }],
            },
          ]}
        >
          <LinearGradient
            colors={sheenColors}
            locations={[0, 0.25, 0.5, 0.75, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.sheenFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    position: 'relative',
  },
  sheenWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  sheenFill: {
    width: '100%',
    height: '100%',
  },
});
