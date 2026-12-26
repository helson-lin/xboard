import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';

import { MOTION, RADIUS, SHADOW, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';

export interface SegmentOption<T extends string | null> {
  value: T;
  label: string;
}

/**
 * Spring-animated sliding segmented control shared across Discover, Profile,
 * and FilterSheet.
 */
export function SegmentedControl<T extends string | null>({
  options,
  value,
  onChange,
  palette,
  size = 'md',
  compactWidth = false,
  accessibilityLabelPrefix,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  palette: Palette;
  size?: 'sm' | 'md';
  compactWidth?: boolean;
  accessibilityLabelPrefix?: string;
}) {
  const padding = size === 'sm' ? 2 : 3;
  const height = size === 'sm' ? 32 : 40;
  const thumbRadius = size === 'sm' ? RADIUS.sm : RADIUS.md - 1;
  const trackRadius = size === 'sm' ? RADIUS.md : RADIUS.lg;
  const count = Math.max(1, options.length);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const [trackWidth, setTrackWidth] = useState(0);
  const slotWidth =
    trackWidth > 0 ? Math.max(0, (trackWidth - padding * 2) / count) : 0;

  const translateX = useRef(new Animated.Value(0)).current;
  const initializedRef = useRef(false);

  useEffect(() => {
    if (slotWidth <= 0) return;
    const target = activeIndex * slotWidth;
    if (!initializedRef.current) {
      initializedRef.current = true;
      translateX.setValue(target);
      return;
    }
    Animated.spring(translateX, {
      toValue: target,
      ...MOTION.spring.tab,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [activeIndex, slotWidth, translateX]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackWidth) >= 0.5) {
      setTrackWidth(w);
    }
  };

  const handlePress = (val: T) => {
    if (val === value) return;
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
    onChange(val);
  };

  return (
    <View
      onLayout={handleLayout}
      accessibilityRole="tablist"
      style={[
        styles.track,
        {
          height,
          padding,
          borderRadius: trackRadius,
          backgroundColor: palette.segmentTrack,
        },
        compactWidth && styles.compact,
      ]}
    >
      {slotWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            !palette.isDark && SHADOW.thumb,
            {
              left: padding,
              top: padding,
              bottom: padding,
              width: slotWidth,
              borderRadius: thumbRadius,
              backgroundColor: palette.segmentThumb,
              borderColor: palette.segmentThumbBorder,
              transform: [{ translateX }],
            },
          ]}
        />
      ) : null}

      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={
              accessibilityLabelPrefix
                ? `${accessibilityLabelPrefix}${opt.label}`
                : opt.label
            }
            onPress={() => handlePress(opt.value)}
            style={styles.item}
          >
            <Text
              numberOfLines={1}
              style={[
                size === 'sm' ? TYPE.caption : TYPE.subhead,
                {
                  color: active ? palette.text : palette.muted,
                  fontWeight: active ? '600' : '500',
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'stretch',
    position: 'relative',
  },
  compact: {
    alignSelf: 'flex-start',
    minWidth: 146,
  },
  thumb: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    zIndex: 1,
  },
});
