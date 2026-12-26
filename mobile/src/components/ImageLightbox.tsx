import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MONO_FONT, MOTION, RADIUS, SPACE, TYPE } from '../design/tokens';
import { isVideoMedia, sortMedia } from '../format';
import type { Palette } from '../theme';
import type { MediaItem, Post } from '../types';
import { Icon, prefetchImages, ProgressiveImage, ScalePressable } from './ui';

const TALL_RATIO_THRESHOLD = 0.56;

const WEB_NO_SELECT =
  Platform.OS === 'web'
    ? ({ userSelect: 'none', WebkitUserSelect: 'none' } as unknown as ViewStyle)
    : undefined;

/**
 * X-style fullscreen image lightbox with hardened gesture physics:
 * - Single-touch horizontal drag paging (never steals 2-finger pinch zoom)
 * - Syncs native iOS zoomScale so zoomed panning never triggers accidental paging
 * - Tighter back-swipe angle guard on ultra-tall scrollable infographics
 * - Syncs viewed frame back to FeedSlide on index change & close (immune to mixed video/image drift)
 * - Self-contained inline save status feedback (never hidden behind Modal backdrop)
 */
export function ImageLightbox({
  visible,
  post,
  initialMediaIndex,
  palette,
  onClose,
  onSyncMediaIndex,
  onSaveCurrent,
}: {
  visible: boolean;
  post: Post | null;
  initialMediaIndex: number;
  palette: Palette;
  onClose: () => void;
  onSyncMediaIndex?: (postId: string, fullMediaIndex: number) => void;
  onSaveCurrent: (post: Post, media: MediaItem) => Promise<boolean> | void;
}) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();

  const lastPostRef = useRef<Post | null>(post);
  if (post) lastPostRef.current = post;
  const activePost = post ?? lastPostRef.current;

  // Keep each image paired with its original index in sortMedia(post) so mixed video+image posts stay 100% aligned
  const imageEntries = useMemo(() => {
    if (!activePost) return [] as { item: MediaItem; fullIndex: number }[];
    return sortMedia(activePost)
      .map((item, fullIndex) => ({ item, fullIndex }))
      .filter(({ item }) => !isVideoMedia(item));
  }, [activePost]);

  const resolvedInitial = useMemo(() => {
    if (imageEntries.length === 0) return 0;
    const exact = imageEntries.findIndex((e) => e.fullIndex === initialMediaIndex);
    if (exact >= 0) return exact;
    return Math.max(0, Math.min(imageEntries.length - 1, initialMediaIndex));
  }, [imageEntries, initialMediaIndex]);

  const [mounted, setMounted] = useState(visible);
  const [index, setIndex] = useState(resolvedInitial);
  const [zoomed, setZoomed] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const lastTapRef = useRef(0);
  const tokenRef = useRef(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragModeRef = useRef<'none' | 'pageX' | 'backX' | 'dismissY'>('none');

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pageOffset = useRef(new Animated.Value(-resolvedInitial * winW)).current;
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  const safeIdx = Math.max(
    0,
    Math.min(Math.max(0, imageEntries.length - 1), index),
  );
  const currentEntry = imageEntries[safeIdx];
  const current = currentEntry?.item;
  const currentRatio =
    current?.width && current?.height && current.width > 0 && current.height > 0
      ? current.width / current.height
      : 1;
  const isCurrentTall = currentRatio < TALL_RATIO_THRESHOLD;

  // Live refs for PanResponder stability
  const safeIdxRef = useRef(safeIdx);
  safeIdxRef.current = safeIdx;
  const imagesLenRef = useRef(imageEntries.length);
  imagesLenRef.current = imageEntries.length;
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;
  const isTallRef = useRef(isCurrentTall);
  isTallRef.current = isCurrentTall;
  const winWRef = useRef(winW);
  winWRef.current = winW;
  const winHRef = useRef(winH);
  winHRef.current = winH;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (visible) {
      setIndex(resolvedInitial);
      safeIdxRef.current = resolvedInitial;
      setZoomed(false);
      zoomedRef.current = false;
      setSaveState('idle');
      dragX.setValue(0);
      dragY.setValue(0);
      pageOffset.setValue(-resolvedInitial * winW);
    }
  }, [visible, resolvedInitial, post?.id, winW, dragX, dragY, pageOffset]);

  useEffect(() => {
    if (visible && dragModeRef.current === 'none') {
      pageOffset.setValue(-safeIdxRef.current * winW);
    }
  }, [winW, visible, pageOffset]);

  // Prefetch adjacent images inside fullscreen lightbox for instant horizontal swiping
  useEffect(() => {
    if (!visible || imageEntries.length <= 1) return;
    const next = imageEntries[safeIdx + 1]?.item.url;
    const prev = imageEntries[safeIdx - 1]?.item.url;
    prefetchImages([next, prev]);
  }, [visible, safeIdx, imageEntries]);

  useEffect(() => {
    const token = (tokenRef.current += 1);
    if (visible) {
      setMounted(true);
      fadeAnim.setValue(0);
      dragX.setValue(0);
      dragY.setValue(0);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: MOTION.duration.normal,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: MOTION.nativeDriver,
      }).start();
    } else if (mounted) {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: MOTION.duration.fast,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: MOTION.nativeDriver,
      }).start(({ finished }) => {
        if (finished && tokenRef.current === token) {
          setMounted(false);
          dragX.setValue(0);
          dragY.setValue(0);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, fadeAnim]);

  const jumpTo = useCallback(
    (next: number, animated = true) => {
      const len = imagesLenRef.current;
      const target = Math.max(0, Math.min(Math.max(0, len - 1), next));
      const changed = target !== safeIdxRef.current;
      setIndex(target);
      safeIdxRef.current = target;
      setZoomed(false);
      zoomedRef.current = false;
      setSaveState('idle');

      if (changed) {
        const entry = imageEntries[target];
        if (activePost && entry) {
          onSyncMediaIndex?.(activePost.id, entry.fullIndex);
        }
        if (Platform.OS !== 'web') {
          void Haptics.selectionAsync().catch(() => {});
        }
      }

      const targetOffset = -target * winWRef.current;
      if (animated) {
        Animated.spring(pageOffset, {
          toValue: targetOffset,
          ...MOTION.spring.tab,
          useNativeDriver: MOTION.nativeDriver,
        }).start();
      } else {
        pageOffset.setValue(targetOffset);
      }
    },
    [activePost, imageEntries, onSyncMediaIndex, pageOffset],
  );

  const jumpToRef = useRef(jumpTo);
  jumpToRef.current = jumpTo;

  // Web keyboard navigation (ArrowLeft / ArrowRight / Escape)
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      } else if (e.key === 'ArrowRight') {
        if (safeIdxRef.current < imagesLenRef.current - 1) {
          jumpToRef.current(safeIdxRef.current + 1, true);
        }
      } else if (e.key === 'ArrowLeft') {
        if (safeIdxRef.current > 0) {
          jumpToRef.current(safeIdxRef.current - 1, true);
        } else {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (e, g) => {
          // Never steal 2-finger pinch zoom or zoomed panning (P0-2)
          if (
            (e.nativeEvent.touches && e.nativeEvent.touches.length > 1) ||
            zoomedRef.current
          ) {
            return false;
          }
          const absX = Math.abs(g.dx);
          const absY = Math.abs(g.dy);

          // Stricter horizontal guard on tall scrollable images to prevent accidental dismissal
          const minX = isTallRef.current ? 22 : 12;
          const aspectSlope = isTallRef.current ? 2.1 : 1.25;

          if (absX > minX && absX > absY * aspectSlope) {
            if (safeIdxRef.current === 0 && g.dx > 0) {
              dragModeRef.current = 'backX';
              return true;
            }
            if (imagesLenRef.current > 1) {
              dragModeRef.current = 'pageX';
              return true;
            }
            return false;
          }

          if (!isTallRef.current && g.dy > 14 && absY > absX * 1.35) {
            dragModeRef.current = 'dismissY';
            return true;
          }
          return false;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          const mode = dragModeRef.current;
          const w = winWRef.current;
          const cur = safeIdxRef.current;
          const maxIdx = Math.max(0, imagesLenRef.current - 1);

          if (mode === 'backX') {
            dragX.setValue(Math.max(0, g.dx));
          } else if (mode === 'pageX') {
            let delta = g.dx;
            if ((cur === 0 && delta > 0) || (cur === maxIdx && delta < 0)) {
              delta *= 0.28;
            }
            pageOffset.setValue(-cur * w + delta);
          } else if (mode === 'dismissY') {
            dragY.setValue(Math.max(0, g.dy));
          }
        },
        onPanResponderRelease: (_, g) => {
          const mode = dragModeRef.current;
          dragModeRef.current = 'none';
          const w = winWRef.current;
          const cur = safeIdxRef.current;
          const maxIdx = Math.max(0, imagesLenRef.current - 1);

          if (mode === 'backX') {
            const shouldDismiss = g.dx > w * 0.22 || g.vx > 0.55;
            if (shouldDismiss) {
              if (Platform.OS !== 'web') {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                  () => {},
                );
              }
              Animated.parallel([
                Animated.timing(dragX, {
                  toValue: w,
                  duration: 180,
                  easing: Easing.out(Easing.cubic),
                  useNativeDriver: MOTION.nativeDriver,
                }),
                Animated.timing(fadeAnim, {
                  toValue: 0,
                  duration: 180,
                  useNativeDriver: MOTION.nativeDriver,
                }),
              ]).start(() => {
                onCloseRef.current();
              });
            } else {
              Animated.spring(dragX, {
                toValue: 0,
                ...MOTION.spring.tab,
                useNativeDriver: MOTION.nativeDriver,
              }).start();
            }
          } else if (mode === 'pageX') {
            if ((g.dx < -w * 0.16 || g.vx < -0.45) && cur < maxIdx) {
              jumpToRef.current(cur + 1, true);
            } else if ((g.dx > w * 0.16 || g.vx > 0.45) && cur > 0) {
              jumpToRef.current(cur - 1, true);
            } else {
              Animated.spring(pageOffset, {
                toValue: -cur * w,
                ...MOTION.spring.tab,
                useNativeDriver: MOTION.nativeDriver,
              }).start();
            }
          } else if (mode === 'dismissY') {
            const shouldDismiss = g.dy > 90 || g.vy > 0.6;
            if (shouldDismiss) {
              if (Platform.OS !== 'web') {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                  () => {},
                );
              }
              Animated.parallel([
                Animated.timing(dragY, {
                  toValue: winHRef.current * 0.5,
                  duration: 180,
                  easing: Easing.out(Easing.cubic),
                  useNativeDriver: MOTION.nativeDriver,
                }),
                Animated.timing(fadeAnim, {
                  toValue: 0,
                  duration: 180,
                  useNativeDriver: MOTION.nativeDriver,
                }),
              ]).start(() => {
                onCloseRef.current();
              });
            } else {
              Animated.spring(dragY, {
                toValue: 0,
                ...MOTION.spring.tab,
                useNativeDriver: MOTION.nativeDriver,
              }).start();
            }
          }
        },
        onPanResponderTerminate: () => {
          dragModeRef.current = 'none';
          Animated.parallel([
            Animated.spring(dragX, {
              toValue: 0,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(dragY, {
              toValue: 0,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
            Animated.spring(pageOffset, {
              toValue: -safeIdxRef.current * winWRef.current,
              ...MOTION.spring.tab,
              useNativeDriver: MOTION.nativeDriver,
            }),
          ]).start();
        },
      }),
    [dragX, dragY, fadeAnim, pageOffset],
  );

  const handleImageTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setZoomed((z) => {
        zoomedRef.current = !z;
        return !z;
      });
    }
    lastTapRef.current = now;
  }, []);

  const handleZoomScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const z = (e.nativeEvent as unknown as { zoomScale?: number }).zoomScale;
      if (typeof z === 'number') {
        const isZ = z > 1.03;
        if (isZ !== zoomedRef.current) {
          zoomedRef.current = isZ;
          setZoomed(isZ);
        }
      }
    },
    [],
  );

  const handleSavePress = useCallback(async () => {
    if (!activePost || !current || saveState === 'saving') return;
    setSaveState('saving');
    try {
      const ok = await onSaveCurrent(activePost, current);
      if (ok !== false) {
        setSaveState('saved');
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => setSaveState('idle'), 1700);
      } else {
        setSaveState('idle');
      }
    } catch {
      setSaveState('idle');
    }
  }, [activePost, current, onSaveCurrent, saveState]);

  if (!mounted || !activePost || imageEntries.length === 0 || !current) {
    return null;
  }

  const specLabel =
    current.width && current.height
      ? `${current.width} × ${current.height}${isCurrentTall ? ' · 长图滚动' : ''}`
      : isCurrentTall
        ? '长图滚动'
        : '原图预览';

  const dragBackdropOpacity = Animated.multiply(
    dragX.interpolate({
      inputRange: [0, Math.max(1, winW * 0.75)],
      outputRange: [1, 0.18],
      extrapolate: 'clamp',
    }),
    dragY.interpolate({
      inputRange: [0, Math.max(1, winH * 0.4)],
      outputRange: [1, 0.22],
      extrapolate: 'clamp',
    }),
  );

  const dragScale = Animated.multiply(
    dragX.interpolate({
      inputRange: [0, Math.max(1, winW)],
      outputRange: [1, 0.94],
      extrapolate: 'clamp',
    }),
    dragY.interpolate({
      inputRange: [0, Math.max(1, winH * 0.5)],
      outputRange: [1, 0.9],
      extrapolate: 'clamp',
    }),
  );

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.host, WEB_NO_SELECT, { opacity: fadeAnim }]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: dragBackdropOpacity }]}
        />

        {/* Unified gesture stage */}
        <Animated.View
          style={[
            styles.stageClip,
            {
              transform: [
                { translateX: dragX },
                { translateY: dragY },
                { scale: dragScale },
              ],
            },
          ]}
          {...panResponder.panHandlers}
        >
          <Animated.View
            style={[
              styles.pageTrack,
              {
                width: imageEntries.length * winW,
                height: winH,
                transform: [{ translateX: pageOffset }],
              },
            ]}
          >
            {imageEntries.map(({ item }, pageIdx) => {
              const near = Math.abs(pageIdx - safeIdx) <= 2;
              if (!near) {
                return (
                  <View
                    key={String(item.id ?? `${item.url}-${pageIdx}`)}
                    style={{ width: winW, height: winH }}
                  />
                );
              }
              const ratio =
                item.width && item.height && item.width > 0 && item.height > 0
                  ? item.width / item.height
                  : 1;
              const isTall = ratio < TALL_RATIO_THRESHOLD;
              const tallHeight = Math.round(winW / Math.max(0.1, ratio));
              const fitW = Math.min(
                winW,
                (winH - insets.top - insets.bottom - 120) * ratio,
              );
              const fitH = fitW / ratio;
              const isPageZoomed = zoomed && pageIdx === safeIdx;

              return (
                <View
                  key={String(item.id ?? `${item.url}-${pageIdx}`)}
                  style={{ width: winW, height: winH }}
                >
                  {isTall ? (
                    <ScrollView
                      style={styles.full}
                      nestedScrollEnabled
                      directionalLockEnabled
                      contentContainerStyle={{
                        paddingTop: insets.top + 56,
                        paddingBottom: Math.max(88, insets.bottom + 76),
                      }}
                      showsVerticalScrollIndicator
                    >
                      <View pointerEvents="none">
                        <ProgressiveImage
                          uri={item.url}
                          palette={palette}
                          contentFit="cover"
                          priority="high"
                          showCenterSpinner
                          darkBackdrop
                          style={{ width: winW, height: tallHeight }}
                        />
                      </View>
                    </ScrollView>
                  ) : Platform.OS === 'ios' || isPageZoomed ? (
                    <ScrollView
                      style={styles.full}
                      nestedScrollEnabled
                      directionalLockEnabled
                      contentContainerStyle={styles.centerContent}
                      maximumZoomScale={4}
                      minimumZoomScale={1}
                      centerContent
                      onScroll={handleZoomScroll}
                      scrollEventThrottle={32}
                      showsHorizontalScrollIndicator={false}
                      showsVerticalScrollIndicator={false}
                    >
                      <Pressable onPress={handleImageTap}>
                        <View pointerEvents="none">
                          <ProgressiveImage
                            uri={item.url}
                            palette={palette}
                            contentFit="contain"
                            priority="high"
                            showCenterSpinner
                            darkBackdrop
                            style={{
                              width: isPageZoomed
                                ? Math.min(winW * 1.9, fitW * 2)
                                : fitW,
                              height: isPageZoomed
                                ? Math.min(winH * 1.9, fitH * 2)
                                : fitH,
                            }}
                          />
                        </View>
                      </Pressable>
                    </ScrollView>
                  ) : (
                    <View style={[styles.full, styles.centerContent]}>
                      <Pressable onPress={handleImageTap}>
                        <View pointerEvents="none">
                          <ProgressiveImage
                            uri={item.url}
                            palette={palette}
                            contentFit="contain"
                            priority="high"
                            showCenterSpinner
                            darkBackdrop
                            style={{ width: fitW, height: fitH }}
                          />
                        </View>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </Animated.View>
        </Animated.View>

        {/* Top floating darkGlass bar */}
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.topBar,
            { top: insets.top + SPACE.sm, opacity: dragBackdropOpacity },
          ]}
        >
          <View style={styles.darkPill}>
            <Text style={[TYPE.caption, MONO_FONT, styles.specText, styles.whiteText]}>
              {specLabel}
            </Text>
          </View>
          <ScalePressable
            pressScale={0.9}
            haptic="selection"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="关闭全屏预览"
            contentStyle={styles.closePill}
          >
            <Icon name="close" size={18} color="#FFFFFF" />
          </ScalePressable>
        </Animated.View>

        {/* Bottom floating darkGlass bar */}
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.bottomBar,
            {
              bottom: Math.max(SPACE.xl, insets.bottom + SPACE.sm),
              opacity: dragBackdropOpacity,
            },
          ]}
        >
          <View style={styles.bottomGlass}>
            <View style={styles.bottomLeft}>
              <Text
                numberOfLines={1}
                style={[TYPE.caption, styles.whiteText, styles.authorName]}
              >
                {activePost.author_name || activePost.author_handle || '原图'}
              </Text>
              {imageEntries.length > 1 ? (
                <View style={styles.navRow}>
                  <ScalePressable
                    pressScale={0.88}
                    haptic="selection"
                    disabled={safeIdx <= 0}
                    onPress={() => jumpTo(safeIdx - 1, true)}
                    accessibilityLabel="上一张"
                    contentStyle={styles.stepBtn}
                  >
                    <Icon name="chevron-left" size={15} color="#FFFFFF" />
                  </ScalePressable>
                  <Text
                    testID="lightbox-counter"
                    style={[TYPE.caption, MONO_FONT, styles.mutedWhite]}
                  >
                    {safeIdx + 1} / {imageEntries.length}
                  </Text>
                  <ScalePressable
                    pressScale={0.88}
                    haptic="selection"
                    disabled={safeIdx >= imageEntries.length - 1}
                    onPress={() => jumpTo(safeIdx + 1, true)}
                    accessibilityLabel="下一张"
                    contentStyle={styles.stepBtn}
                  >
                    <Icon name="chevron-right" size={15} color="#FFFFFF" />
                  </ScalePressable>
                </View>
              ) : null}
            </View>

            <ScalePressable
              pressScale={0.94}
              haptic="light"
              disabled={saveState === 'saving'}
              onPress={() => void handleSavePress()}
              accessibilityRole="button"
              accessibilityLabel="保存原图"
              contentStyle={[
                styles.saveCta,
                {
                  backgroundColor:
                    saveState === 'saved' ? palette.success : '#FFFFFF',
                },
              ]}
            >
              {saveState === 'saving' ? (
                <ActivityIndicator size="small" color="#0D0D0F" />
              ) : (
                <Icon
                  name={saveState === 'saved' ? 'check-circle' : 'download'}
                  size={14}
                  color={saveState === 'saved' ? '#FFFFFF' : '#0D0D0F'}
                />
              )}
              <Text
                style={[
                  TYPE.caption,
                  styles.saveCtaText,
                  saveState === 'saved' && styles.whiteText,
                ]}
              >
                {saveState === 'saving'
                  ? '保存中…'
                  : saveState === 'saved'
                    ? '已保存'
                    : '保存原图'}
              </Text>
            </ScalePressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
    position: 'relative',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#08080A',
  },
  stageClip: {
    flex: 1,
    overflow: 'hidden',
  },
  pageTrack: {
    flexDirection: 'row',
  },
  full: {
    flex: 1,
  },
  centerContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    position: 'absolute',
    left: SPACE.lg,
    right: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  darkPill: {
    paddingHorizontal: SPACE.md,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(24, 24, 28, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  closePill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(24, 24, 28, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    position: 'absolute',
    left: SPACE.lg,
    right: SPACE.lg,
    zIndex: 10,
  },
  bottomGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.md,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.sm,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(24, 24, 28, 0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(22px) saturate(180%)',
          WebkitBackdropFilter: 'blur(22px) saturate(180%)',
        } as object)
      : {}),
  },
  bottomLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    minWidth: 0,
  },
  authorName: {
    fontWeight: '600',
    flexShrink: 1,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteText: {
    color: '#FFFFFF',
  },
  specText: {
    letterSpacing: 0.2,
  },
  mutedWhite: {
    color: 'rgba(255, 255, 255, 0.76)',
    fontWeight: '600',
  },
  saveCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 13,
    borderRadius: RADIUS.full,
  },
  saveCtaText: {
    color: '#0D0D0F',
    fontWeight: '600',
  },
});
