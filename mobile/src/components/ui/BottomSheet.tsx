import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MOTION, RADIUS, SHADOW, SPACE } from '../../design/tokens';
import type { Palette } from '../../theme';
import { Divider } from './Divider';

/**
 * Unified Apple-style bottom sheet with independent backdrop fade,
 * spring slide-up, dynamic travel distance, and swipe-down-to-dismiss.
 */
export function BottomSheet({
  visible,
  palette,
  onClose,
  header,
  footer,
  maxHeight = '82%',
  scrollable = true,
  children,
}: {
  visible: boolean;
  palette: Palette;
  onClose: () => void;
  header?: ReactNode;
  footer?: ReactNode;
  maxHeight?: `${number}%` | number;
  scrollable?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const sheetTravel = Math.max(480, Math.round(windowHeight * 0.92));
  const [mounted, setMounted] = useState(visible);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const sheetY = useRef(new Animated.Value(sheetTravel)).current;
  const animTokenRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const token = (animTokenRef.current += 1);
    if (visible) {
      setMounted(true);
      backdropAnim.setValue(0);
      sheetY.setValue(sheetTravel);
      requestAnimationFrame(() => {
        if (animTokenRef.current !== token) return;
        Animated.parallel([
          Animated.timing(backdropAnim, {
            toValue: 1,
            duration: MOTION.duration.normal,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: MOTION.nativeDriver,
          }),
          Animated.spring(sheetY, {
            toValue: 0,
            ...MOTION.spring.sheet,
            useNativeDriver: MOTION.nativeDriver,
          }),
        ]).start();
      });
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: MOTION.nativeDriver,
        }),
        Animated.timing(sheetY, {
          toValue: sheetTravel,
          duration: 190,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: MOTION.nativeDriver,
        }),
      ]).start(({ finished }) => {
        if (finished && animTokenRef.current === token) {
          setMounted(false);
        }
      });
    }
    // Only respond to visible transitions (mounted & sheetTravel read intentionally).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, backdropAnim, sheetY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          const nextY = g.dy >= 0 ? g.dy : g.dy * 0.18;
          sheetY.setValue(nextY);
          const dragFade = Math.max(0.15, Math.min(1, 1 - nextY / 360));
          backdropAnim.setValue(dragFade);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || g.vy > 0.7) {
            onCloseRef.current();
            return;
          }
          Animated.parallel([
            Animated.spring(sheetY, {
              toValue: 0,
              ...MOTION.spring.sheet,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.timing(backdropAnim, {
              toValue: 1,
              duration: MOTION.duration.fast,
              useNativeDriver: MOTION.nativeDriver,
            }),
          ]).start();
        },
        onPanResponderTerminate: () => {
          Animated.parallel([
            Animated.spring(sheetY, {
              toValue: 0,
              ...MOTION.spring.sheet,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.timing(backdropAnim, {
              toValue: 1,
              duration: MOTION.duration.fast,
              useNativeDriver: MOTION.nativeDriver,
            }),
          ]).start();
        },
      }),
    [backdropAnim, sheetY],
  );

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Animated.View
          pointerEvents="auto"
          style={[
            styles.backdrop,
            {
              backgroundColor: palette.backdrop,
              opacity: backdropAnim,
            },
          ]}
        >
          <Pressable style={styles.backdropTap} onPress={onClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            SHADOW.sheet,
            {
              maxHeight,
              backgroundColor: palette.card,
              borderColor: palette.border,
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          {/* Swipe-down handle region (Grabber + Header) */}
          <View {...panResponder.panHandlers}>
            <View style={styles.grabberWrap}>
              <View
                style={[styles.grabber, { backgroundColor: palette.grabber }]}
              />
            </View>
            {header ? (
              <View style={styles.header}>{header}</View>
            ) : null}
          </View>

          {scrollable ? (
            <ScrollView
              style={styles.body}
              contentContainerStyle={[
                styles.bodyContent,
                !footer && {
                  paddingBottom: Math.max(SPACE.xl, insets.bottom + SPACE.md),
                },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={styles.bodyContent}>{children}</View>
          )}

          {footer ? (
            <>
              <Divider palette={palette} variant="subtle" inset="content" />
              <View
                style={[
                  styles.footer,
                  { paddingBottom: Math.max(SPACE.lg, insets.bottom + SPACE.sm) },
                ]}
              >
                {footer}
              </View>
            </>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  backdropTap: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: RADIUS.sheet,
    borderTopRightRadius: RADIUS.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: SPACE.sm,
    paddingBottom: SPACE.xxs,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    paddingHorizontal: SPACE.lg + 2,
    paddingTop: SPACE.sm,
    paddingBottom: SPACE.sm,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: SPACE.lg + 2,
    gap: SPACE.lg,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACE.lg + 2,
    paddingTop: SPACE.md,
  },
});
