import {
  type ComponentRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  FlatList,
  LayoutAnimation,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { Image, type ImageLoadEventData } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import {
  MONO_FONT,
  MOTION,
  RADIUS,
  SHADOW,
  SPACE,
  TYPE,
} from '../design/tokens';
import { isVideoMedia, sortMedia } from '../format';
import type { Palette } from '../theme';
import type { MediaItem, Post, Tag } from '../types';
import { FeedVideoPlayer } from './FeedVideoPlayer';
import {
  Icon,
  IconButton,
  prefetchImages,
  ProgressiveImage,
  ScalePressable,
} from './ui';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const MIN_STAGE_RATIO = 0.56; // 9:16 soft clamp prevents skinny tall bookmark strips
const MAX_STAGE_RATIO = 1.91;

// Apple Photos morphing filmstrip geometry
const SLICE_W = 18;
const SLICE_H = 30;
const ACTIVE_TILE_W = 34;
const ACTIVE_TILE_H = 36;
const SLICE_GAP = 4;
const ACTIVE_BREATH_MARGIN = 5;

function getDisplayRatio(item?: MediaItem | null, fallbackRatio = 1): number {
  const raw =
    item?.width && item?.height && item.width > 0 && item.height > 0
      ? item.width / item.height
      : fallbackRatio;
  return Math.max(MIN_STAGE_RATIO, Math.min(MAX_STAGE_RATIO, raw));
}

/**
 * Aspect-ratio fitted image frame with soft 9:16 clamping for ultra-tall
 * infographics/palettes, tap-to-lightbox, long-press Gallery Focus, and
 * hairline border overlay. Zero corner buttons so artwork corners stay 100% pure.
 */
function TightImageFrame({
  item,
  maxWidth,
  maxHeight,
  palette,
  onPress,
  onLongPress,
  onPressOut,
  onRatioResolved,
}: {
  item: MediaItem;
  maxWidth: number;
  maxHeight: number;
  palette: Palette;
  onPress: () => void;
  onLongPress: () => void;
  onPressOut: () => void;
  onRatioResolved?: (ratio: number) => void;
}) {
  const [loadedRatio, setLoadedRatio] = useState<number | null>(null);

  const rawRatio =
    item.width && item.height && item.width > 0 && item.height > 0
      ? item.width / item.height
      : (loadedRatio ?? 1);

  const isUltraTall = rawRatio < MIN_STAGE_RATIO;
  const displayRatio = Math.max(
    MIN_STAGE_RATIO,
    Math.min(MAX_STAGE_RATIO, rawRatio),
  );

  const maxW = Math.max(120, maxWidth);
  const maxH = Math.max(120, maxHeight);
  const fitW = Math.min(maxW, maxH * displayRatio);
  const fitH = fitW / displayRatio;

  const handleLoad = useCallback(
    (e: ImageLoadEventData) => {
      const w = e.source?.width;
      const h = e.source?.height;
      if (w && h && w > 0 && h > 0) {
        const r = w / h;
        setLoadedRatio(r);
        onRatioResolved?.(r);
      }
    },
    [onRatioResolved],
  );

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={260}
      accessibilityRole="button"
      accessibilityLabel={isUltraTall ? '长图，轻点全屏滚动查看' : '轻点全屏查看大图'}
      style={[
        styles.imgFrame,
        {
          width: fitW,
          height: fitH,
          backgroundColor: palette.surface,
        },
      ]}
    >
      <ProgressiveImage
        uri={item.url}
        palette={palette}
        contentFit="cover"
        contentPosition={isUltraTall ? 'top' : 'center'}
        priority="high"
        transition={220}
        showCenterSpinner
        retryable
        onLoad={handleLoad}
        style={styles.fullImg}
      />

      {isUltraTall ? (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.44)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.tallFade}
          />
          <View pointerEvents="none" style={styles.tallBadge}>
            <Icon name="expand" size={11} color="#FFFFFF" />
            <Text style={[TYPE.micro, styles.tallBadgeText]}>
              长图 · 轻点全览
            </Text>
          </View>
        </>
      ) : null}

      <View
        pointerEvents="none"
        style={[styles.imgBorderOverlay, { borderColor: palette.hairline }]}
      />
    </Pressable>
  );
}

/**
 * Frameless Apple Photos-style morphing filmstrip scrubber:
 * - Uses absolute pageX + measureInWindow so real-device touch scrubbing never jumps across child slices (P0-3)
 * - Inactive slices collapse to 18x30 (dark opacity 0.72 so dark artworks stay crisp)
 * - Active tile morphs smoothly to 34x36 with 5pt breathing margins on both sides
 * - Compact subtle tabular counter sits right beside the filmstrip so artwork corners remain 100% pure
 */
function FilmstripScrubber({
  media,
  posterUrl,
  activeIndex,
  palette,
  maxWidth,
  onSelect,
}: {
  media: MediaItem[];
  posterUrl?: string | null;
  activeIndex: number;
  palette: Palette;
  maxWidth: number;
  onSelect: (idx: number, animated?: boolean) => void;
}) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const stripRef = useRef<ComponentRef<typeof View>>(null);
  const stripMetricsRef = useRef({ left: 0, width: 0 });
  const lastScrubIdxRef = useRef(activeIndex);
  const mediaLenRef = useRef(media.length);
  mediaLenRef.current = media.length;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const counterReserve = 42;
  const availW = Math.max(120, maxWidth - 32 - counterReserve);
  const estimatedContentW =
    (media.length - 1) * (SLICE_W + SLICE_GAP) +
    ACTIVE_TILE_W +
    ACTIVE_BREATH_MARGIN * 2 +
    16;
  const overflows = estimatedContentW > availW;

  useEffect(() => {
    if (!overflows) return;
    const approxX = activeIndex * (SLICE_W + SLICE_GAP);
    const target = Math.max(0, approxX - availW / 2 + ACTIVE_TILE_W / 2);
    scrollRef.current?.scrollTo({ x: target, animated: true });
  }, [activeIndex, availW, overflows]);

  const measureStrip = useCallback(() => {
    stripRef.current?.measureInWindow((x, _y, w) => {
      if (w > 0) {
        stripMetricsRef.current = { left: x, width: w };
      }
    });
  }, []);

  const pickIndexFromPageX = useCallback((pageX: number) => {
    const { left, width } = stripMetricsRef.current;
    if (width <= 0) return;
    const ratio = Math.max(0, Math.min(0.9999, (pageX - left) / width));
    const idx = Math.min(
      mediaLenRef.current - 1,
      Math.max(0, Math.floor(ratio * mediaLenRef.current)),
    );
    if (idx !== lastScrubIdxRef.current) {
      lastScrubIdxRef.current = idx;
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => {});
      }
      onSelectRef.current(idx, false);
    }
  }, []);

  // True absolute-coordinate scrubbing works cleanly on real iOS/Android touch screens
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          !overflows &&
          Math.abs(g.dx) > 6 &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.35,
        onPanResponderGrant: (e) => {
          lastScrubIdxRef.current = activeIndex;
          const pageX = e.nativeEvent.pageX;
          if (stripMetricsRef.current.width > 0) {
            pickIndexFromPageX(pageX);
          } else {
            stripRef.current?.measureInWindow((x, _y, w) => {
              if (w > 0) {
                stripMetricsRef.current = { left: x, width: w };
                pickIndexFromPageX(pageX);
              }
            });
          }
        },
        onPanResponderMove: (e) => {
          pickIndexFromPageX(e.nativeEvent.pageX);
        },
      }),
    [activeIndex, overflows, pickIndexFromPageX],
  );

  const fadeLeftColors = palette.isDark
    ? ([palette.bg, 'rgba(16, 16, 16, 0)'] as const)
    : ([palette.bg, 'rgba(255, 255, 255, 0)'] as const);
  const fadeRightColors = palette.isDark
    ? (['rgba(16, 16, 16, 0)', palette.bg] as const)
    : (['rgba(255, 255, 255, 0)', palette.bg] as const);

  const inactiveOpacity = palette.isDark ? 0.72 : 0.58;

  const tiles = media.map((m, j) => {
    const active = j === activeIndex;
    const vid = isVideoMedia(m);
    const thumbUri = vid ? posterUrl : m.url;
    return (
      <ScalePressable
        key={String(m.id ?? `${m.url}-${j}`)}
        pressScale={0.9}
        haptic="selection"
        hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
        onPress={() => onSelect(j, true)}
        accessibilityLabel={`第 ${j + 1} 帧`}
        style={active ? styles.activeTileOuter : undefined}
        contentStyle={[
          active ? styles.activeTile : styles.sliceTile,
          active && !palette.isDark && SHADOW.thumb,
          {
            backgroundColor: palette.surface,
            borderColor: active ? palette.text : palette.hairline,
            borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
            opacity: active ? 1 : inactiveOpacity,
          },
        ]}
      >
        {thumbUri ? (
          <ProgressiveImage
            uri={thumbUri}
            palette={palette}
            contentFit="cover"
            transition={140}
            style={styles.fullImg}
          />
        ) : null}
        {vid ? (
          <View style={styles.thumbPlayOverlay}>
            <Icon name="play" size={active ? 11 : 8} color="#FFFFFF" />
          </View>
        ) : null}
      </ScalePressable>
    );
  });

  return (
    <View style={[styles.filmstripRow, { maxWidth: maxWidth - 32 }]}>
      <View style={[styles.filmstripHost, { maxWidth: availW }]}>
        {overflows ? (
          <>
            <ScrollView
              ref={scrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filmstripScroll}
            >
              {tiles}
            </ScrollView>
            <LinearGradient
              pointerEvents="none"
              colors={fadeLeftColors}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.filmstripFadeLeft}
            />
            <LinearGradient
              pointerEvents="none"
              colors={fadeRightColors}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.filmstripFadeRight}
            />
          </>
        ) : (
          <View
            ref={stripRef}
            onLayout={measureStrip}
            style={styles.filmstripStatic}
            {...panResponder.panHandlers}
          >
            {tiles}
          </View>
        )}
      </View>

      <Text
        numberOfLines={1}
        style={[
          TYPE.micro,
          MONO_FONT,
          styles.filmstripCounter,
          { color: palette.subtle },
        ]}
      >
        {activeIndex + 1}/{media.length}
      </Text>
    </View>
  );
}

export const FeedSlide = memo(function FeedSlide({
  post,
  slideIndex,
  syncedMediaIndex,
  scrollY,
  width,
  height,
  bottomInset = 0,
  palette,
  isActive,
  isNearby = true,
  focusMode = false,
  muted,
  onToggleMuted,
  onMediaIndexChange,
  onFocusModeChange,
  onOpenLightbox,
  onOpenDetail,
  onFilterAuthor,
  onSaveCurrent,
}: {
  post: Post;
  slideIndex: number;
  syncedMediaIndex?: number;
  scrollY: Animated.Value;
  width: number;
  height: number;
  bottomInset?: number;
  palette: Palette;
  isActive: boolean;
  isNearby?: boolean;
  focusMode?: boolean;
  muted: boolean;
  onToggleMuted: () => void;
  tags: Tag[];
  onMediaIndexChange: (postId: string, idx: number) => void;
  onFocusModeChange: (active: boolean) => void;
  onOpenLightbox: (post: Post, mediaIndex: number) => void;
  onOpenDetail: (post: Post, mediaIndex: number) => void;
  onFilterAuthor: (handle: string) => void;
  onFilterTag: (tag: string) => void;
  onSaveCurrent: (post: Post, media: MediaItem | null) => void;
  onCopyLink: (post: Post) => void;
}) {
  const [mediaIndex, setMediaIndex] = useState(0);
  const [fallbackRatio, setFallbackRatio] = useState(1);
  const [stageSize, setStageSize] = useState({
    width,
    height: Math.max(300, height - bottomInset - 72),
  });
  const carouselRef = useRef<FlatList<MediaItem>>(null);
  const longPressedRef = useRef(false);

  const focusAnim = useRef(new Animated.Value(0)).current;
  const ambientAnim = useRef(new Animated.Value(isActive ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(focusAnim, {
      toValue: focusMode ? 1 : 0,
      ...MOTION.spring.tab,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [focusAnim, focusMode]);

  useEffect(() => {
    Animated.timing(ambientAnim, {
      toValue: isActive ? 1 : 0,
      duration: MOTION.duration.slow,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [ambientAnim, isActive]);

  const media = useMemo(() => sortMedia(post), [post]);
  const safeIdx = media.length ? Math.min(mediaIndex, media.length - 1) : 0;
  const currentMedia = media.length ? media[safeIdx] : null;
  const handle = post.author_handle?.replace(/^@/, '') || null;
  const displayName = post.author_name || (handle ? `@${handle}` : '未知作者');
  const cleanCaption = useMemo(
    () => (post.text ?? '').replace(/\s+/g, ' ').trim(),
    [post.text],
  );

  const scrollCarouselTo = useCallback(
    (targetIdx: number, animated: boolean) => {
      const offset = targetIdx * width;
      const run = () => {
        try {
          carouselRef.current?.scrollToOffset({ offset, animated });
        } catch {
          /* ignore */
        }
      };
      run();
      if (!animated) {
        requestAnimationFrame(() => {
          requestAnimationFrame(run);
        });
      }
    },
    [width],
  );

  // Sync back when user changes frame inside fullscreen ImageLightbox (P0-2)
  useEffect(() => {
    if (
      typeof syncedMediaIndex === 'number' &&
      syncedMediaIndex >= 0 &&
      syncedMediaIndex < media.length &&
      syncedMediaIndex !== mediaIndex
    ) {
      setMediaIndex(syncedMediaIndex);
      scrollCarouselTo(syncedMediaIndex, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncedMediaIndex, media.length, scrollCarouselTo]);

  // Ensure horizontal carousel stays locked on safeIdx when returning from another tab or modal
  useEffect(() => {
    if (isActive && media.length > 1 && safeIdx > 0) {
      scrollCarouselTo(safeIdx, false);
    }
  }, [isActive, media.length, safeIdx, scrollCarouselTo]);

  // Prefetch next 2 carousel frames when this multi-image slide is active
  useEffect(() => {
    if (!isActive || media.length <= 1) return;
    const upcoming: (string | null | undefined)[] = [];
    for (const offset of [1, 2, -1]) {
      const target = media[safeIdx + offset];
      if (target && !isVideoMedia(target)) {
        upcoming.push(target.url);
      }
    }
    prefetchImages(upcoming);
  }, [isActive, media, safeIdx]);

  // Ambient glow source for dark mode (Idea 4)
  const ambientUri = useMemo(() => {
    if (!currentMedia) return null;
    return isVideoMedia(currentMedia) ? post.poster_url : currentMedia.url;
  }, [currentMedia, post.poster_url]);

  // Scroll Depth interpolation (Idea 1)
  const safeH = Math.max(1, height);
  const inputRange = [
    (slideIndex - 1) * safeH,
    slideIndex * safeH,
    (slideIndex + 1) * safeH,
  ];
  const depthScale = scrollY.interpolate({
    inputRange,
    outputRange: [0.94, 1, 0.94],
    extrapolate: 'clamp',
  });
  const depthOpacity = scrollY.interpolate({
    inputRange,
    outputRange: [0.5, 1, 0.5],
    extrapolate: 'clamp',
  });

  const focusStageScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.045],
  });
  const chromeOpacity = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
  });
  const chromeShiftY = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 10],
  });

  const onStageLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0) {
      setStageSize((prev) =>
        Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
          ? prev
          : { width: w, height: h },
      );
    }
  };

  const handleCarouselMomentumEnd = (
    e: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    const x = e.nativeEvent.contentOffset.x;
    if (width <= 0) return;
    const next = Math.max(0, Math.min(media.length - 1, Math.round(x / width)));
    if (next !== mediaIndex) {
      if (Platform.OS !== 'web') {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setMediaIndex(next);
      onMediaIndexChange(post.id, next);
    }
  };

  const jumpToFrame = useCallback(
    (idx: number, animated = true) => {
      if (Platform.OS !== 'web') {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setMediaIndex(idx);
      onMediaIndexChange(post.id, idx);
      carouselRef.current?.scrollToOffset({ offset: idx * width, animated });
    },
    [onMediaIndexChange, post.id, width],
  );

  const handleImageLongPress = useCallback(() => {
    longPressedRef.current = true;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
    }
    onFocusModeChange(true);
  }, [onFocusModeChange]);

  const handleImagePressOut = useCallback(() => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      onFocusModeChange(false);
    }
  }, [onFocusModeChange]);

  const handleImageTap = useCallback(
    (idx: number) => {
      if (longPressedRef.current) return;
      onOpenLightbox(post, idx);
    },
    [onOpenLightbox, post],
  );

  // Unified 16pt Swiss horizontal rail (width - 32) + tight 14pt artwork-to-filmstrip binding (P0-3 + P1-2)
  const railMaxW = Math.max(120, width - 32);
  const usableStageH = Math.max(200, stageSize.height - SPACE.sm);
  const maxCarouselH = Math.max(
    160,
    media.length > 1 ? usableStageH - 58 : usableStageH,
  );

  // Bind carousel height tightly to actual tallest/first frame height so filmstrip hugs 14pt below artwork!
  const leadRatio = getDisplayRatio(media[0], fallbackRatio);
  const boundFrameW = Math.min(railMaxW, maxCarouselH * leadRatio);
  const boundCarouselH = Math.min(
    maxCarouselH,
    Math.max(180, Math.round(boundFrameW / leadRatio) + 4),
  );

  // Optical gallery hang: lift square/landscape single cards ~4% above geometric center (P1-2)
  const isWideOrSquare =
    media.length === 1 && getDisplayRatio(media[0], fallbackRatio) >= 0.85;

  return (
    <View style={[styles.slide, { width, height, backgroundColor: palette.bg }]}>
      {/* Pure Gallery Stage with Scroll Depth & Gallery Focus Scale */}
      <Animated.View
        style={[
          styles.stage,
          isWideOrSquare && styles.stageOpticalLift,
          {
            opacity: depthOpacity,
            transform: [{ scale: Animated.multiply(depthScale, focusStageScale) }],
          },
        ]}
        onLayout={onStageLayout}
      >
        {/* Darkroom Ambient Bounce Glow (Idea 4 — clipped & fully dissolved into #101010) */}
        {palette.isDark && ambientUri && isNearby ? (
          <View pointerEvents="none" style={styles.ambientWrap}>
            <Animated.View
              style={[
                styles.ambientImgLayer,
                {
                  opacity: ambientAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 0.2],
                  }),
                },
              ]}
            >
              <Image
                source={{ uri: ambientUri }}
                contentFit="cover"
                blurRadius={72}
                style={styles.ambientImg}
              />
            </Animated.View>
            <LinearGradient
              colors={[
                '#101010',
                'rgba(16, 16, 16, 0)',
                'rgba(16, 16, 16, 0)',
                '#101010',
              ]}
              locations={[0, 0.26, 0.74, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.ambientVignette}
            />
          </View>
        ) : null}

        {media.length > 1 ? (
          <View style={styles.multiGroup}>
            <FlatList
              ref={carouselRef}
              data={media}
              horizontal
              pagingEnabled
              directionalLockEnabled
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(m, idx) => String(m.id ?? `${m.url}-${idx}`)}
              onMomentumScrollEnd={handleCarouselMomentumEnd}
              style={{ width, height: boundCarouselH }}
              getItemLayout={(_, idx) => ({
                length: width,
                offset: width * idx,
                index: idx,
              })}
              renderItem={({ item, index: j }) => (
                <View style={[styles.frameCell, { width, height: boundCarouselH }]}>
                  {isVideoMedia(item) ? (
                    <FeedVideoPlayer
                      item={item}
                      posterUrl={post.poster_url}
                      palette={palette}
                      isActive={isActive && j === safeIdx}
                      shouldMountPlayer={isNearby && Math.abs(j - safeIdx) <= 1}
                      muted={muted}
                      onToggleMuted={onToggleMuted}
                      stageWidth={width}
                      stageHeight={boundCarouselH}
                    />
                  ) : (
                    <TightImageFrame
                      item={item}
                      maxWidth={railMaxW}
                      maxHeight={boundCarouselH - 4}
                      palette={palette}
                      onPress={() => handleImageTap(safeIdx)}
                      onLongPress={handleImageLongPress}
                      onPressOut={handleImagePressOut}
                      onRatioResolved={j === 0 ? setFallbackRatio : undefined}
                    />
                  )}
                </View>
              )}
            />

            {/* Frameless Apple Photos Morphing Filmstrip locked 14pt beneath artwork (P0-3) */}
            <Animated.View
              pointerEvents={focusMode ? 'none' : 'auto'}
              style={[
                styles.filmstripDock,
                {
                  opacity: chromeOpacity,
                  transform: [{ translateY: chromeShiftY }],
                },
              ]}
            >
              <FilmstripScrubber
                media={media}
                posterUrl={post.poster_url}
                activeIndex={safeIdx}
                palette={palette}
                maxWidth={width}
                onSelect={jumpToFrame}
              />
            </Animated.View>
          </View>
        ) : media.length === 1 ? (
          <View style={[styles.singleWrap, { width, height: usableStageH }]}>
            {isVideoMedia(media[0]) ? (
              <FeedVideoPlayer
                item={media[0]}
                posterUrl={post.poster_url}
                palette={palette}
                isActive={isActive}
                shouldMountPlayer={isNearby}
                muted={muted}
                onToggleMuted={onToggleMuted}
                stageWidth={stageSize.width}
                stageHeight={usableStageH}
              />
            ) : (
              <TightImageFrame
                item={media[0]}
                maxWidth={railMaxW}
                maxHeight={usableStageH - 8}
                palette={palette}
                onPress={() => handleImageTap(0)}
                onLongPress={handleImageLongPress}
                onPressOut={handleImagePressOut}
                onRatioResolved={setFallbackRatio}
              />
            )}
          </View>
        ) : (
          <ScrollView
            nestedScrollEnabled
            contentContainerStyle={styles.textOnlyScroll}
          >
            <View
              style={[
                styles.textOnlyCard,
                {
                  backgroundColor: palette.groupSurface,
                  borderColor: palette.dividerSubtle,
                },
              ]}
            >
              <View style={styles.textOnlyTop}>
                <Text
                  style={[
                    TYPE.callout,
                    styles.textOnlyAuthor,
                    { color: palette.muted },
                  ]}
                >
                  {displayName}
                </Text>
                <IconButton
                  icon="more"
                  variant="surface"
                  palette={palette}
                  size={34}
                  iconSize={16}
                  accessibilityLabel="查看详情"
                  onPress={() => onOpenDetail(post, 0)}
                />
              </View>
              <Text style={[TYPE.body, styles.textOnlyBody, { color: palette.text }]}>
                {post.text || '（纯文字灵感）'}
              </Text>
            </View>
          </ScrollView>
        )}
      </Animated.View>

      {/* Douyin-style Minimal Editorial Footer aligned on 16pt Swiss grid + single-thumb actions (P1-1 + P1-2) */}
      {media.length > 0 ? (
        <Animated.View
          pointerEvents={focusMode ? 'none' : 'auto'}
          style={[
            styles.creditFooter,
            {
              paddingBottom: Math.max(14, bottomInset + 4),
              opacity: chromeOpacity,
              transform: [{ translateY: chromeShiftY }],
            },
          ]}
        >
          <View style={styles.creditRow}>
            <ScalePressable
              pressScale={0.94}
              haptic="selection"
              disabled={!handle}
              onPress={() => {
                if (handle) onFilterAuthor(handle);
              }}
              hitSlop={4}
              accessibilityRole={handle ? 'button' : undefined}
              accessibilityLabel={handle ? `查看 @${handle} 全部作品` : displayName}
              style={styles.creditAuthorFlex}
              contentStyle={styles.creditAuthorBtn}
            >
              {post.author_avatar ? (
                <Image
                  source={{ uri: post.author_avatar }}
                  contentFit="cover"
                  style={[
                    styles.creditAvatar,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.hairline,
                    },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.creditAvatar,
                    styles.creditAvatarFallback,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.hairline,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPE.micro,
                      styles.creditAvatarText,
                      { color: palette.text },
                    ]}
                  >
                    {displayName.slice(0, 2).toUpperCase()}
                  </Text>
                </View>
              )}
              <Text
                numberOfLines={1}
                style={[
                  TYPE.callout,
                  styles.creditName,
                  { color: palette.text },
                ]}
              >
                {displayName}
              </Text>
              {post.author_verified ? (
                <Icon name="check-circle" size={13} color={palette.info} />
              ) : null}
              {handle && post.author_name ? (
                <Text
                  numberOfLines={1}
                  style={[TYPE.caption, styles.creditHandle, { color: palette.subtle }]}
                >
                  @{handle}
                </Text>
              ) : null}
            </ScalePressable>

            {/* Whisper-quiet right-aligned thumb-zone icons (zero pill clutter, 46pt HIG hit targets) */}
            <View style={styles.creditActions}>
              <IconButton
                icon="download"
                iconSize={17}
                size={34}
                color={palette.muted}
                palette={palette}
                accessibilityLabel="保存素材"
                onPress={() => onSaveCurrent(post, currentMedia)}
              />
              <IconButton
                icon="more"
                iconSize={17}
                size={34}
                color={palette.muted}
                palette={palette}
                accessibilityLabel="查看详情"
                onPress={() => onOpenDetail(post, safeIdx)}
              />
            </View>
          </View>

          {cleanCaption ? (
            <Pressable
              onPress={() => onOpenDetail(post, safeIdx)}
              hitSlop={{ top: 4, bottom: 6, left: 0, right: 0 }}
              accessibilityRole="button"
              accessibilityLabel="查看完整描述与详情"
            >
              <Text
                numberOfLines={2}
                style={[
                  TYPE.subhead,
                  styles.creditCaption,
                  { color: palette.muted },
                ]}
              >
                {cleanCaption}
              </Text>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  slide: {
    flexDirection: 'column',
    overflow: 'hidden',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: SPACE.xs,
    position: 'relative',
  },
  stageOpticalLift: {
    paddingBottom: 22,
  },
  multiGroup: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  ambientWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  ambientImgLayer: {
    width: '100%',
    height: '100%',
  },
  ambientImg: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.18 }],
  },
  ambientVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  frameCell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  imgFrame: {
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    position: 'relative',
  },
  imgBorderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  tallFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 44,
  },
  tallBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(16, 16, 18, 0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  tallBadgeText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  filmstripDock: {
    height: ACTIVE_TILE_H + 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filmstripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  filmstripHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    height: ACTIVE_TILE_H + 4,
  },
  filmstripScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SLICE_GAP,
    paddingHorizontal: 18,
  },
  filmstripStatic: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SLICE_GAP,
    paddingHorizontal: 4,
  },
  filmstripFadeLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: 22,
  },
  filmstripFadeRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 22,
  },
  filmstripCounter: {
    fontWeight: '600',
    flexShrink: 0,
  },
  sliceTile: {
    width: SLICE_W,
    height: SLICE_H,
    borderRadius: 5,
    overflow: 'hidden',
    position: 'relative',
  },
  activeTileOuter: {
    marginHorizontal: ACTIVE_BREATH_MARGIN,
  },
  activeTile: {
    width: ACTIVE_TILE_W,
    height: ACTIVE_TILE_H,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbPlayOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textOnlyScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACE.lg,
  },
  textOnlyCard: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACE.xxl,
    gap: SPACE.md,
  },
  textOnlyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textOnlyAuthor: {
    fontWeight: '600',
  },
  textOnlyBody: {
    lineHeight: 26,
  },
  creditFooter: {
    paddingHorizontal: SPACE.lg,
    paddingTop: SPACE.xs,
    gap: 4,
  },
  creditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
  },
  creditAuthorFlex: {
    flex: 1,
    minWidth: 0,
  },
  creditAuthorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  creditActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginRight: -6,
    flexShrink: 0,
  },
  creditAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  creditAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  creditAvatarText: {
    fontWeight: '700',
    fontSize: 9,
  },
  creditName: {
    fontWeight: '600',
    flexShrink: 1,
  },
  creditHandle: {
    fontWeight: '400',
    flexShrink: 2,
  },
  creditCaption: {
    lineHeight: 20,
    fontWeight: '400',
  },
});
