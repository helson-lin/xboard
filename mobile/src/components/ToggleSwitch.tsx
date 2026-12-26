import { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';

import { MOTION, SHADOW } from '../design/tokens';
import type { Palette } from '../theme';

const TRACK_W = 46;
const TRACK_H = 28;
const THUMB_SIZE = 22;
const PADDING = 3;
const TRAVEL = TRACK_W - THUMB_SIZE - PADDING * 2;

/** Consistent monochrome Apple-style spring toggle switch across iOS, Android, and Web. */
export function ToggleSwitch({
  value,
  onValueChange,
  palette,
  accessibilityLabel,
  disabled = false,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  palette: Palette;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: value ? 1 : 0,
      ...MOTION.spring.toggle,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [anim, value]);

  const trackBg = value
    ? palette.isDark
      ? '#F3F5F7'
      : '#111113'
    : palette.isDark
      ? '#323236'
      : '#E5E5EA';

  const thumbBg = value
    ? palette.isDark
      ? '#101010'
      : '#FFFFFF'
    : '#FFFFFF';

  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, TRAVEL],
  });

  const handlePress = () => {
    if (disabled) return;
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.track,
        {
          backgroundColor: trackBg,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          SHADOW.thumb,
          {
            backgroundColor: thumbBg,
            transform: [{ translateX }],
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    padding: PADDING,
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
});
