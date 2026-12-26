import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { MOTION, RADIUS, SHADOW, SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';

/**
 * Precision 270-degree track + crisp rotating arc spinner (replaces heavy
 * default ActivityIndicator in subtle loading pills).
 */
export function ArcSpinner({
  size = 14,
  strokeWidth = 2,
  color,
  trackColor,
}: {
  size?: number;
  strokeWidth?: number;
  color: string;
  trackColor: string;
}) {
  const rot = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    rot.setValue(0);
    const anim = Animated.loop(
      Animated.timing(rot, {
        toValue: 1,
        duration: 840,
        easing: Easing.linear,
        useNativeDriver: MOTION.nativeDriver,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [rot]);

  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const spin = rot.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        transform: [{ rotate: spin }],
      }}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${c * 0.28} ${c * 0.72}`}
          strokeLinecap="round"
          fill="none"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
    </Animated.View>
  );
}

/**
 * Ultra-thin 2px elastic indeterminate progress beam sweeping along the top
 * edge while a screen is fetching or refreshing.
 */
export function TopProgressBar({
  visible,
  palette,
  top = 0,
}: {
  visible: boolean;
  palette: Palette;
  top?: number;
}) {
  const { width } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const fade = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const travel = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(fade, {
        toValue: 1,
        duration: 160,
        useNativeDriver: MOTION.nativeDriver,
      }).start();
    } else if (mounted) {
      Animated.timing(fade, {
        toValue: 0,
        duration: 220,
        useNativeDriver: MOTION.nativeDriver,
      }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, fade]);

  useEffect(() => {
    if (!mounted) return;
    travel.setValue(0);
    const anim = Animated.loop(
      Animated.timing(travel, {
        toValue: 1,
        duration: 1950,
        easing: Easing.bezier(0.38, 0.04, 0.35, 0.96),
        useNativeDriver: MOTION.nativeDriver,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [mounted, travel]);

  if (!mounted) return null;

  const segW = Math.max(88, Math.round(width * 0.34));
  const translateX = travel.interpolate({
    inputRange: [0, 1],
    outputRange: [-segW, width + segW * 0.2],
  });
  const scaleX = travel.interpolate({
    inputRange: [0, 0.42, 0.78, 1],
    outputRange: [0.45, 1.25, 0.9, 0.45],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.barHost,
        {
          top,
          opacity: fade,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.barBeam,
          {
            width: segW,
            backgroundColor: palette.info,
            transform: [{ translateX }, { scaleX }],
          },
        ]}
      />
    </Animated.View>
  );
}

const WEB_PILL_BLUR =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(16px) saturate(160%)',
        WebkitBackdropFilter: 'blur(16px) saturate(160%)',
      } as unknown as ViewStyle)
    : undefined;

/**
 * Unobtrusive corner floating `[ ◐ Loading ]` status pill anchored cleanly at
 * bottom-right above the tab bar so the artwork stage stays 100% pure.
 */
export function FloatingLoadingPill({
  visible,
  label = '加载中',
  palette,
  bottom,
  delayMs = 200,
}: {
  visible: boolean;
  label?: string;
  palette: Palette;
  bottom: number;
  delayMs?: number;
}) {
  const [shown, setShown] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      Animated.timing(anim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: MOTION.nativeDriver,
      }).start(({ finished }) => {
        if (finished) setShown(false);
      });
      return;
    }

    const timer = setTimeout(() => {
      setShown(true);
      Animated.spring(anim, {
        toValue: 1,
        ...MOTION.spring.toast,
        useNativeDriver: MOTION.nativeDriver,
      }).start();
    }, delayMs);

    return () => clearTimeout(timer);
  }, [visible, delayMs, anim]);

  if (!shown) return null;

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [8, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pillHost,
        {
          bottom,
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        style={[
          styles.pill,
          WEB_PILL_BLUR,
          !palette.isDark && SHADOW.thumb,
          {
            backgroundColor: palette.isDark
              ? 'rgba(24, 24, 28, 0.88)'
              : 'rgba(255, 255, 255, 0.94)',
            borderColor: palette.isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : palette.hairline,
          },
        ]}
      >
        <ArcSpinner
          size={13}
          strokeWidth={1.85}
          color={palette.info}
          trackColor={
            palette.isDark
              ? 'rgba(255, 255, 255, 0.16)'
              : 'rgba(13, 13, 15, 0.10)'
          }
        />
        <Text style={[TYPE.caption, styles.pillText, { color: palette.text }]}>
          {label}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  barHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    overflow: 'hidden',
    zIndex: 40,
  },
  barBeam: {
    height: 2,
    borderRadius: 1,
  },
  pillHost: {
    position: 'absolute',
    right: SPACE.lg,
    zIndex: 25,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: {
    fontWeight: '500',
  },
});
