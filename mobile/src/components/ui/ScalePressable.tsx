import { type ReactNode, useCallback, useRef } from 'react';
import {
  type AccessibilityRole,
  type AccessibilityState,
  Animated,
  type GestureResponderEvent,
  Platform,
  Pressable,
  type Insets,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';

import { MOTION } from '../../design/tokens';

export type HapticKind = 'none' | 'selection' | 'light';

/** Pressable with uniform spring-scale tactile feedback across all surfaces. */
export function ScalePressable({
  children,
  onPress,
  onLongPress,
  delayLongPress,
  onPressIn,
  onPressOut,
  pressScale = 0.965,
  haptic = 'none',
  disabled = false,
  hitSlop,
  style,
  contentStyle,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  testID,
}: {
  children: ReactNode;
  onPress?: (e: GestureResponderEvent) => void;
  onLongPress?: (e: GestureResponderEvent) => void;
  delayLongPress?: number;
  onPressIn?: (e: GestureResponderEvent) => void;
  onPressOut?: (e: GestureResponderEvent) => void;
  pressScale?: number;
  haptic?: HapticKind;
  disabled?: boolean;
  hitSlop?: number | Insets;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  testID?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = useCallback(
    (toValue: number) => {
      Animated.spring(scale, {
        toValue,
        ...MOTION.spring.press,
        useNativeDriver: MOTION.nativeDriver,
      }).start();
    },
    [scale],
  );

  const handlePressIn = useCallback(
    (e: GestureResponderEvent) => {
      if (!disabled) animateTo(pressScale);
      onPressIn?.(e);
    },
    [animateTo, disabled, onPressIn, pressScale],
  );

  const handlePressOut = useCallback(
    (e: GestureResponderEvent) => {
      animateTo(1);
      onPressOut?.(e);
    },
    [animateTo, onPressOut],
  );

  const handlePress = useCallback(
    (e: GestureResponderEvent) => {
      if (disabled) return;
      if (Platform.OS !== 'web' && haptic !== 'none') {
        if (haptic === 'light') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {},
          );
        } else {
          void Haptics.selectionAsync().catch(() => {});
        }
      }
      onPress?.(e);
    },
    [disabled, haptic, onPress],
  );

  return (
    <Pressable
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={handlePress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={
        disabled ? { ...accessibilityState, disabled: true } : accessibilityState
      }
      testID={testID}
      style={style}
    >
      <Animated.View
        style={[
          contentStyle,
          {
            transform: [{ scale }],
            opacity: disabled ? 0.42 : 1,
          },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
