import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import {
  Image,
  type ImageContentFit,
  type ImageContentPosition,
  type ImageLoadEventData,
  type ImageStyle,
} from 'expo-image';

import { RADIUS, SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';
import { Icon } from './Icon';
import { ArcSpinner } from './LoadingChrome';
import { ShimmerSurface } from './ShimmerSurface';

// Track URIs already decoded this session so scrolling back never flashes a skeleton
const loadedUriCache = new Set<string>();
const MAX_URI_CACHE = 400;

export function markUriLoaded(uri: string): void {
  if (loadedUriCache.size >= MAX_URI_CACHE) {
    const first = loadedUriCache.values().next().value;
    if (first) loadedUriCache.delete(first);
  }
  loadedUriCache.add(uri);
}

/**
 * Prefetch upcoming image URLs into expo-image memory-disk cache so swiping
 * between slides or carousel frames feels instant.
 */
export function prefetchImages(uris: (string | null | undefined)[]): void {
  const unique = Array.from(
    new Set(
      uris.filter(
        (u): u is string => Boolean(u && !loadedUriCache.has(u)),
      ),
    ),
  );
  if (unique.length === 0) return;
  try {
    void Image.prefetch(unique, 'memory-disk').catch(() => {});
  } catch {
    /* ignore unsupported platform errors */
  }
}

/**
 * Progressive image with left-to-right sweeping light-wave shimmer, delayed
 * unobtrusive corner ArcSpinner pill (never covers the center of the artwork),
 * smooth crossfade, and tap-to-retry on error.
 */
export function ProgressiveImage({
  uri,
  palette,
  contentFit = 'cover',
  contentPosition = 'center',
  priority = 'normal',
  transition = 220,
  showCenterSpinner = false,
  darkBackdrop = false,
  retryable = false,
  style,
  imageStyle,
  onLoad,
}: {
  uri: string;
  palette: Palette;
  contentFit?: ImageContentFit;
  contentPosition?: ImageContentPosition;
  priority?: 'low' | 'normal' | 'high';
  transition?: number;
  showCenterSpinner?: boolean;
  darkBackdrop?: boolean;
  retryable?: boolean;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  onLoad?: (e: ImageLoadEventData) => void;
}) {
  const alreadyCached = loadedUriCache.has(uri);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(
    alreadyCached ? 'loaded' : 'loading',
  );
  const [showSlowIndicator, setShowSlowIndicator] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const cached = loadedUriCache.has(uri);
    setStatus(cached ? 'loaded' : 'loading');
    setShowSlowIndicator(false);
    setRetryKey(0);
  }, [uri]);

  // Only reveal corner indicator if loading takes >240ms so cached/LAN hits never flicker
  useEffect(() => {
    if (status !== 'loading' || !showCenterSpinner) {
      setShowSlowIndicator(false);
      return;
    }
    const timer = setTimeout(() => setShowSlowIndicator(true), 240);
    return () => clearTimeout(timer);
  }, [status, showCenterSpinner, retryKey]);

  const handleLoad = useCallback(
    (e: ImageLoadEventData) => {
      markUriLoaded(uri);
      setStatus('loaded');
      onLoad?.(e);
    },
    [uri, onLoad],
  );

  const handleError = useCallback(() => {
    setStatus('error');
  }, []);

  const handleRetry = useCallback(() => {
    setStatus('loading');
    setShowSlowIndicator(false);
    setRetryKey((k) => k + 1);
  }, []);

  const isDark = darkBackdrop || palette.isDark;

  return (
    <View style={[styles.wrap, style]}>
      {status === 'loading' ? (
        <ShimmerSurface
          palette={palette}
          darkBackdrop={darkBackdrop}
          style={styles.fill}
        />
      ) : null}

      <Image
        key={`${uri}#${retryKey}`}
        source={{ uri }}
        contentFit={contentFit}
        contentPosition={contentPosition}
        cachePolicy="memory-disk"
        priority={priority}
        transition={alreadyCached ? 0 : transition}
        onLoad={handleLoad}
        onError={handleError}
        style={[styles.fill, imageStyle]}
      />

      {/* Quiet corner `[ ◐ 加载中 ]` badge when high-res image takes >240ms */}
      {status === 'loading' && showSlowIndicator ? (
        <View pointerEvents="none" style={styles.cornerPillHost}>
          <View
            style={[
              styles.cornerPill,
              {
                backgroundColor: isDark
                  ? 'rgba(20, 20, 24, 0.82)'
                  : 'rgba(255, 255, 255, 0.92)',
                borderColor: isDark
                  ? 'rgba(255, 255, 255, 0.14)'
                  : palette.hairline,
              },
            ]}
          >
            <ArcSpinner
              size={12}
              strokeWidth={1.8}
              color={palette.info}
              trackColor={
                isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(13, 13, 15, 0.10)'
              }
            />
            <Text
              style={[
                TYPE.micro,
                styles.cornerPillText,
                { color: isDark ? 'rgba(255,255,255,0.86)' : palette.text },
              ]}
            >
              加载中
            </Text>
          </View>
        </View>
      ) : null}

      {status === 'error' ? (
        <View
          style={[
            styles.fill,
            styles.center,
            styles.errorOverlay,
            {
              backgroundColor: darkBackdrop
                ? 'rgba(20, 20, 24, 0.92)'
                : palette.surface,
            },
          ]}
        >
          <Icon
            name="wifi-off"
            size={showCenterSpinner ? 22 : 16}
            color={darkBackdrop ? 'rgba(255,255,255,0.55)' : palette.subtle}
          />
          {retryable ? (
            <Pressable
              onPress={handleRetry}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="重新加载图片"
              style={[
                styles.retryPill,
                {
                  backgroundColor: darkBackdrop
                    ? 'rgba(255, 255, 255, 0.14)'
                    : palette.bg,
                  borderColor: darkBackdrop
                    ? 'rgba(255, 255, 255, 0.2)'
                    : palette.hairline,
                },
              ]}
            >
              <Text
                style={[
                  TYPE.micro,
                  { color: darkBackdrop ? '#FFFFFF' : palette.text },
                ]}
              >
                轻点重试
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerPillHost: {
    position: 'absolute',
    top: SPACE.sm + 2,
    right: SPACE.sm + 2,
  },
  cornerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cornerPillText: {
    fontWeight: '500',
  },
  errorOverlay: {
    gap: 8,
  },
  retryPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
