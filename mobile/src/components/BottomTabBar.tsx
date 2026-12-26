import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import {
  CONTROL_HEIGHT,
  MOTION,
  RADIUS,
  SHADOW,
  SPACE,
  TYPE,
} from '../design/tokens';
import type { Palette } from '../theme';
import type { TabKey } from '../types';
import { DuotoneIcon, type DuotoneIconName } from './ui/DuotoneIcon';
import { Icon } from './ui/Icon';
import { ScalePressable } from './ui/ScalePressable';

type TabSpec = {
  key: Exclude<TabKey, 'ingest'>;
  label: string;
  icon: DuotoneIconName;
};

const MAIN_TABS: TabSpec[] = [
  {
    key: 'feed',
    label: '刷设计',
    icon: 'component',
  },
  {
    key: 'discover',
    label: '发现',
    icon: 'layout-dashboard',
  },
  {
    key: 'profile',
    label: '设置',
    icon: 'settings',
  },
];

const CAPSULE_PAD = 4;

export const BOTTOM_CAPSULE_HEIGHT = CONTROL_HEIGHT.tabCapsule;

/** Balanced Face ID bottom offset: 24pt on 34pt Home Indicator iPhones, 12pt on non-notched devices. */
export function getBottomBarOffset(bottomInset: number): number {
  return bottomInset > 0 ? Math.max(16, bottomInset - 10) : SPACE.md;
}

export function getBottomBarHeight(bottomInset: number): number {
  return BOTTOM_CAPSULE_HEIGHT + getBottomBarOffset(bottomInset) + 10;
}

const WEB_GLASS_STYLE =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(28px) saturate(190%)',
        WebkitBackdropFilter: 'blur(28px) saturate(190%)',
      } as unknown as ViewStyle)
    : undefined;

export interface ClipboardPromptSpec {
  onIngest: () => void;
  onDismiss: () => void;
}

export function BottomTabBar({
  activeTab,
  palette,
  bottomInset,
  hasActiveFilters,
  hidden = false,
  recessed = false,
  clipboardPrompt = null,
  onSelect,
}: {
  activeTab: TabKey;
  palette: Palette;
  bottomInset: number;
  hasActiveFilters: boolean;
  hidden?: boolean;
  recessed?: boolean;
  clipboardPrompt?: ClipboardPromptSpec | null;
  onSelect: (tab: TabKey) => void;
}) {
  const bottomOffset = getBottomBarOffset(bottomInset);
  const isWeb = Platform.OS === 'web';
  const isAndroid = Platform.OS === 'android';
  const ingestActive = activeTab === 'ingest';
  const activeMainIdx = MAIN_TABS.findIndex((t) => t.key === activeTab);

  const [rowWidth, setRowWidth] = useState(0);
  const slotWidth =
    rowWidth > 0 ? Math.max(0, (rowWidth - CAPSULE_PAD * 2) / MAIN_TABS.length) : 0;

  const pillX = useRef(new Animated.Value(0)).current;
  const pillStretchX = useRef(new Animated.Value(1)).current;
  const pillStretchY = useRef(new Animated.Value(1)).current;
  const pillPresence = useRef(new Animated.Value(ingestActive ? 0 : 1)).current;
  const orbPresence = useRef(new Animated.Value(ingestActive ? 1 : 0)).current;
  const barVisibility = useRef(new Animated.Value(hidden ? 0 : 1)).current;
  const barRecess = useRef(new Animated.Value(recessed ? 1 : 0)).current;
  const clipAnim = useRef(new Animated.Value(0)).current;
  // Threads-style per-tab tactile spring pop when a tab activates
  const tabPopAnims = useRef(MAIN_TABS.map(() => new Animated.Value(1))).current;

  const initXRef = useRef(false);
  const draggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragHoverIdxRef = useRef(activeMainIdx);
  const slotWidthRef = useRef(slotWidth);
  slotWidthRef.current = slotWidth;
  const activeMainIdxRef = useRef(activeMainIdx);
  activeMainIdxRef.current = activeMainIdx;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (slotWidth <= 0 || activeMainIdx < 0 || draggingRef.current) return;
    const targetX = activeMainIdx * slotWidth;
    if (!initXRef.current) {
      initXRef.current = true;
      pillX.setValue(targetX);
      return;
    }
    // Threads-style tactile icon spring bounce + liquid glass elastic stretch during travel
    const activePop = tabPopAnims[activeMainIdx];
    if (activePop) {
      activePop.setValue(0.82);
      Animated.spring(activePop, {
        toValue: 1,
        tension: 260,
        friction: 13,
        useNativeDriver: MOTION.nativeDriver,
      }).start();
    }
    Animated.parallel([
      Animated.spring(pillX, {
        toValue: targetX,
        ...MOTION.spring.tab,
        useNativeDriver: MOTION.nativeDriver,
      }),
      Animated.sequence([
        Animated.timing(pillStretchX, {
          toValue: 1.06,
          duration: 90,
          useNativeDriver: MOTION.nativeDriver,
        }),
        Animated.spring(pillStretchX, {
          toValue: 1,
          ...MOTION.spring.tab,
          useNativeDriver: MOTION.nativeDriver,
        }),
      ]),
      Animated.sequence([
        Animated.timing(pillStretchY, {
          toValue: 0.95,
          duration: 90,
          useNativeDriver: MOTION.nativeDriver,
        }),
        Animated.spring(pillStretchY, {
          toValue: 1,
          ...MOTION.spring.tab,
          useNativeDriver: MOTION.nativeDriver,
        }),
      ]),
    ]).start();
  }, [activeMainIdx, slotWidth, pillX, pillStretchX, pillStretchY, tabPopAnims]);

  useEffect(() => {
    Animated.parallel([
      Animated.spring(pillPresence, {
        toValue: ingestActive ? 0 : 1,
        ...MOTION.spring.tab,
        useNativeDriver: MOTION.nativeDriver,
      }),
      Animated.spring(orbPresence, {
        toValue: ingestActive ? 1 : 0,
        ...MOTION.spring.tab,
        useNativeDriver: MOTION.nativeDriver,
      }),
    ]).start();
  }, [ingestActive, orbPresence, pillPresence]);

  useEffect(() => {
    Animated.spring(barVisibility, {
      toValue: hidden ? 0 : 1,
      ...MOTION.spring.tab,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [hidden, barVisibility]);

  useEffect(() => {
    Animated.spring(barRecess, {
      toValue: recessed ? 1 : 0,
      ...MOTION.spring.tab,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [recessed, barRecess]);

  useEffect(() => {
    Animated.spring(clipAnim, {
      toValue: clipboardPrompt ? 1 : 0,
      ...MOTION.spring.toast,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [clipboardPrompt, clipAnim]);

  // Interactive finger-tracking drag across the 3-tab Liquid Glass capsule (Idea 2)
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          slotWidthRef.current > 0 &&
          Math.abs(g.dx) > 8 &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
        onPanResponderGrant: () => {
          draggingRef.current = true;
          const baseIdx = Math.max(0, activeMainIdxRef.current);
          dragStartXRef.current = baseIdx * slotWidthRef.current;
          dragHoverIdxRef.current = baseIdx;
          Animated.parallel([
            Animated.spring(pillPresence, {
              toValue: 1,
              ...MOTION.spring.press,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pillStretchX, {
              toValue: 1.07,
              ...MOTION.spring.press,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pillStretchY, {
              toValue: 0.94,
              ...MOTION.spring.press,
              useNativeDriver: MOTION.nativeDriver,
            }),
          ]).start();
        },
        onPanResponderMove: (_, g) => {
          const sw = slotWidthRef.current;
          if (sw <= 0) return;
          const maxX = sw * (MAIN_TABS.length - 1);
          const rawX = dragStartXRef.current + g.dx;
          const clampedX = Math.max(0, Math.min(maxX, rawX));
          pillX.setValue(clampedX);

          const hoverIdx = Math.max(
            0,
            Math.min(MAIN_TABS.length - 1, Math.round(clampedX / sw)),
          );
          if (hoverIdx !== dragHoverIdxRef.current) {
            dragHoverIdxRef.current = hoverIdx;
            if (Platform.OS !== 'web') {
              void Haptics.selectionAsync().catch(() => {});
            }
          }
        },
        onPanResponderRelease: () => {
          draggingRef.current = false;
          const sw = slotWidthRef.current;
          const targetIdx = dragHoverIdxRef.current;
          const targetTab = MAIN_TABS[targetIdx]?.key;
          Animated.parallel([
            Animated.spring(pillX, {
              toValue: targetIdx * sw,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pillStretchX, {
              toValue: 1,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pillStretchY, {
              toValue: 1,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
          ]).start();
          if (targetTab) {
            onSelectRef.current(targetTab);
          }
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false;
          const sw = slotWidthRef.current;
          const baseIdx = Math.max(0, activeMainIdxRef.current);
          Animated.parallel([
            Animated.spring(pillX, {
              toValue: baseIdx * sw,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pillStretchX, {
              toValue: 1,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pillStretchY, {
              toValue: 1,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
          ]).start();
        },
      }),
    [pillPresence, pillStretchX, pillStretchY, pillX],
  );

  const handleRowLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - rowWidth) >= 0.5) {
      setRowWidth(w);
    }
  };

  const rimColor = palette.isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(0, 0, 0, 0.08)';
  const innerRimColor = palette.isDark
    ? 'rgba(255, 255, 255, 0.20)'
    : 'rgba(255, 255, 255, 0.88)';
  const orbActiveRimColor = palette.isDark
    ? 'rgba(255, 255, 255, 0.30)'
    : 'rgba(0, 0, 0, 0.16)';

  const glassFill = palette.isDark
    ? isWeb
      ? 'rgba(24, 24, 28, 0.76)'
      : 'rgba(22, 22, 26, 0.56)'
    : isWeb
      ? 'rgba(255, 255, 255, 0.80)'
      : 'rgba(255, 255, 255, 0.52)';

  const sheenColors = palette.isDark
    ? (['rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.02)'] as const)
    : (['rgba(255, 255, 255, 0.65)', 'rgba(255, 255, 255, 0.08)'] as const);

  const activePillBg = palette.isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(0, 0, 0, 0.075)';
  const activePillBorder = palette.isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.72)';

  // Plan A: Achromatic Studio Duotone — crisp monochrome ink + frosted secondary tone
  const activeIconColor = palette.isDark ? '#FFFFFF' : '#0D0D0F';
  const activeSecondaryOpacity = palette.isDark ? 0.40 : 0.34;
  const inactiveIconPrimary = palette.isDark
    ? 'rgba(255, 255, 255, 0.46)'
    : 'rgba(13, 13, 15, 0.42)';
  const inactiveIconSecondary = palette.isDark
    ? 'rgba(255, 255, 255, 0.23)'
    : 'rgba(13, 13, 15, 0.19)';
  const inactiveFg = palette.isDark
    ? 'rgba(255, 255, 255, 0.56)'
    : 'rgba(13, 13, 15, 0.52)';

  const blurIntensity = Platform.OS === 'ios' ? 58 : 75;

  // Avoid Android elevation shadow muddiness on translucent BlurView (P0-2)
  const elevationStyle: ViewStyle | undefined = isAndroid
    ? undefined
    : palette.isDark
      ? SHADOW.glassDark
      : SHADOW.glassLight;

  const pillScale = pillPresence.interpolate({
    inputRange: [0, 1],
    outputRange: [0.88, 1],
  });
  const orbInnerScale = orbPresence.interpolate({
    inputRange: [0, 1],
    outputRange: [0.72, 1],
  });
  const orbPlusRotate = orbPresence.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });
  const orbPlusScale = orbPresence.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  const barTranslateY = Animated.add(
    barVisibility.interpolate({
      inputRange: [0, 1],
      outputRange: [26, 0],
    }),
    barRecess.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 4],
    }),
  );
  const barOpacity = Animated.multiply(
    barVisibility,
    barRecess.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0.92],
    }),
  );
  const clipTranslateY = clipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={[
        styles.outerHost,
        {
          bottom: bottomOffset,
          opacity: barOpacity,
          transform: [{ translateY: barTranslateY }],
        },
      ]}
    >
      {/* Floating Clipboard One-Tap Ingest Pill (Idea 7) */}
      {clipboardPrompt ? (
        <Animated.View
          style={[
            styles.clipWrap,
            {
              opacity: clipAnim,
              transform: [{ translateY: clipTranslateY }],
            },
          ]}
        >
          <View
            style={[
              styles.clipShell,
              elevationStyle,
              {
                borderColor: palette.isDark
                  ? 'rgba(255, 255, 255, 0.22)'
                  : 'rgba(0, 0, 0, 0.10)',
              },
            ]}
          >
            <BlurView
              intensity={blurIntensity}
              tint={palette.isDark ? 'dark' : 'light'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={[
                styles.clipBlur,
                WEB_GLASS_STYLE,
                { backgroundColor: glassFill },
              ]}
            >
              <Pressable
                onPress={clipboardPrompt.onIngest}
                accessibilityRole="button"
                accessibilityLabel="检测到剪贴板链接，一键入库"
                style={styles.clipPress}
              >
                <View style={[styles.clipDot, { backgroundColor: palette.info }]} />
                <Text style={[TYPE.caption, { color: palette.text, fontWeight: '600' }]}>
                  剪贴板有链接
                </Text>
                <View style={[styles.clipCta, { backgroundColor: palette.primary }]}>
                  <Text
                    style={[
                      TYPE.micro,
                      { color: palette.primaryFg, fontWeight: '600' },
                    ]}
                  >
                    一键入库
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={clipboardPrompt.onDismiss}
                hitSlop={8}
                accessibilityLabel="忽略剪贴板提示"
                style={styles.clipDismiss}
              >
                <Icon name="close" size={14} color={palette.muted} />
              </Pressable>
            </BlurView>
          </View>
        </Animated.View>
      ) : null}

      <View
        pointerEvents="box-none"
        accessibilityRole="tablist"
        style={styles.host}
      >
        {/* Left: Apple Liquid Glass Floating Capsule with Drag-to-Select Sliding Lens */}
        <View
          style={[
            styles.capsuleShadow,
            elevationStyle,
            { borderColor: rimColor },
          ]}
        >
          <BlurView
            intensity={blurIntensity}
            tint={palette.isDark ? 'dark' : 'light'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={[
              styles.capsuleClip,
              WEB_GLASS_STYLE,
              { backgroundColor: glassFill },
            ]}
          >
            <LinearGradient
              pointerEvents="none"
              colors={sheenColors}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.fillAbs}
            />
            {/* Continuous perimeter specular inner hairline (replaces hard-clipped bar) */}
            <View
              pointerEvents="none"
              style={[styles.continuousRim, { borderColor: innerRimColor }]}
            />

            <View
              onLayout={handleRowLayout}
              style={styles.capsuleRow}
              {...panResponder.panHandlers}
            >
              {slotWidth > 0 ? (
                <Animated.View
                  testID="bottom-tab-lens"
                  pointerEvents="none"
                  style={[
                    styles.slidingLens,
                    {
                      left: CAPSULE_PAD,
                      width: slotWidth,
                      backgroundColor: activePillBg,
                      borderColor: activePillBorder,
                      opacity: pillPresence,
                      transform: [
                        { translateX: pillX },
                        { scale: pillScale },
                        { scaleX: pillStretchX },
                        { scaleY: pillStretchY },
                      ],
                    },
                  ]}
                />
              ) : null}

              {MAIN_TABS.map((tab, idx) => {
                const active = tab.key === activeTab;
                const labelFg = active ? activeIconColor : inactiveFg;
                return (
                  <ScalePressable
                    key={tab.key}
                    pressScale={0.93}
                    haptic="selection"
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={tab.label}
                    onPress={() => onSelect(tab.key)}
                    style={styles.tabTouch}
                    contentStyle={styles.tabBtn}
                  >
                    <Animated.View
                      style={[
                        styles.iconWrap,
                        { transform: [{ scale: tabPopAnims[idx] }] },
                      ]}
                    >
                      <DuotoneIcon
                        name={tab.icon}
                        size={21}
                        color={active ? activeIconColor : inactiveIconPrimary}
                        secondaryColor={
                          active ? undefined : inactiveIconSecondary
                        }
                        secondaryOpacity={activeSecondaryOpacity}
                      />
                      {tab.key === 'discover' && hasActiveFilters ? (
                        <View
                          style={[styles.dot, { backgroundColor: palette.info }]}
                        />
                      ) : null}
                    </Animated.View>
                    <Text
                      style={[
                        TYPE.micro,
                        {
                          color: labelFg,
                          fontWeight: active ? '600' : '500',
                        },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </BlurView>
        </View>

        {/* Right: Detached Floating Liquid Glass "+" Orb (outer shell scales as one unit!) */}
        <ScalePressable
          pressScale={0.92}
          haptic="selection"
          accessibilityRole="tab"
          accessibilityState={{ selected: ingestActive }}
          accessibilityLabel="入库"
          onPress={() => onSelect('ingest')}
          contentStyle={[
            styles.orbShell,
            elevationStyle,
            {
              borderColor: clipboardPrompt
                ? palette.info
                : ingestActive
                  ? orbActiveRimColor
                  : rimColor,
            },
          ]}
        >
          <BlurView
            intensity={blurIntensity}
            tint={palette.isDark ? 'dark' : 'light'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={[
              styles.orbFill,
              WEB_GLASS_STYLE,
              { backgroundColor: glassFill },
            ]}
          >
            <LinearGradient
              pointerEvents="none"
              colors={sheenColors}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.fillAbs}
            />
            <View
              pointerEvents="none"
              style={[styles.continuousRim, { borderColor: innerRimColor }]}
            />
            {/* Borderless soft inner tint (no double concentric ring!) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.orbInnerPill,
                {
                  backgroundColor: activePillBg,
                  opacity: orbPresence,
                  transform: [{ scale: orbInnerScale }],
                },
              ]}
            />
            <Animated.View
              style={{
                transform: [
                  { rotate: orbPlusRotate },
                  { scale: orbPlusScale },
                ],
              }}
            >
              <Icon
                name="plus"
                size={22}
                color={ingestActive ? palette.text : inactiveFg}
              />
            </Animated.View>
          </BlurView>
        </ScalePressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outerHost: {
    position: 'absolute',
    left: SPACE.lg,
    right: SPACE.lg,
    zIndex: 30,
    gap: SPACE.sm,
  },
  host: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
  },
  fillAbs: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  continuousRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: BOTTOM_CAPSULE_HEIGHT / 2 - 1,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  capsuleShadow: {
    flex: 1,
    height: BOTTOM_CAPSULE_HEIGHT,
    borderRadius: BOTTOM_CAPSULE_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  capsuleClip: {
    flex: 1,
    borderRadius: BOTTOM_CAPSULE_HEIGHT / 2 - 0.5,
    overflow: 'hidden',
  },
  capsuleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: CAPSULE_PAD,
    position: 'relative',
  },
  slidingLens: {
    position: 'absolute',
    top: CAPSULE_PAD,
    bottom: CAPSULE_PAD,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabTouch: {
    flex: 1,
    height: 48,
    zIndex: 1,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  orbShell: {
    width: BOTTOM_CAPSULE_HEIGHT,
    height: BOTTOM_CAPSULE_HEIGHT,
    borderRadius: BOTTOM_CAPSULE_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  orbFill: {
    flex: 1,
    borderRadius: BOTTOM_CAPSULE_HEIGHT / 2 - 0.5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  orbInnerPill: {
    position: 'absolute',
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  clipWrap: {
    alignSelf: 'flex-end',
  },
  clipShell: {
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  clipBlur: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: SPACE.md,
    paddingRight: SPACE.xs,
    paddingVertical: 6,
    gap: SPACE.xs,
  },
  clipPress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  clipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  clipCta: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  clipDismiss: {
    padding: 4,
  },
});
