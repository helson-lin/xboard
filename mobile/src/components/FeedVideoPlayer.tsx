import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useVideoPlayer, VideoView } from 'expo-video';

import { MONO_FONT, MOTION, RADIUS, SPACE, TYPE } from '../design/tokens';
import { formatDuration } from '../format';
import type { Palette } from '../theme';
import type { MediaItem } from '../types';
import { Icon, IconButton, ProgressiveImage } from './ui';

function formatPreciseTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function ActiveVideoSurface({
  item,
  posterUrl,
  palette,
  isActive,
  muted,
  onToggleMuted,
  fitW,
  fitH,
}: {
  item: MediaItem;
  posterUrl?: string | null;
  palette: Palette;
  isActive: boolean;
  muted: boolean;
  onToggleMuted: () => void;
  fitW: number;
  fitH: number;
}) {
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(item.duration ?? 0);

  const badgeAnim = useRef(new Animated.Value(0)).current;
  const slowAnim = useRef(new Animated.Value(0)).current;
  const scrubRef = useRef(false);
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const trackWidthRef = useRef(Math.max(80, fitW - 20));
  trackWidthRef.current = Math.max(80, fitW - 20);
  const scrubStartXRef = useRef(0);
  const scrubStartTimeRef = useRef(0);

  const player = useVideoPlayer(item.url, (p) => {
    p.loop = true;
    p.muted = muted;
    p.timeUpdateEventInterval = 0.1;
  });

  useEventListener(player, 'playingChange', (payload) => {
    setPlaying(payload.isPlaying);
    if (payload.isPlaying) {
      setBuffering(false);
      setHasRenderedFrame(true);
    }
  });

  useEventListener(player, 'statusChange', (payload) => {
    if (payload.status === 'loading') {
      setBuffering(true);
    } else if (payload.status === 'readyToPlay') {
      setBuffering(false);
      if (player.duration > 0) {
        setDuration(player.duration);
      }
    } else if (payload.status === 'error') {
      setBuffering(false);
    }
  });

  useEventListener(player, 'timeUpdate', (payload) => {
    if (!scrubRef.current) {
      setCurrentTime(payload.currentTime);
    }
    if (payload.currentTime > 0.02) {
      setHasRenderedFrame(true);
      setBuffering(false);
    }
    if (player.duration > 0 && Math.abs(player.duration - durationRef.current) > 0.2) {
      setDuration(player.duration);
    }
  });

  useEffect(() => {
    Animated.spring(badgeAnim, {
      toValue: !playing && !buffering && !scrubbing ? 1 : 0,
      ...MOTION.spring.press,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [badgeAnim, playing, buffering, scrubbing]);

  useEffect(() => {
    Animated.spring(slowAnim, {
      toValue: slowMo ? 1 : 0,
      ...MOTION.spring.press,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [slowAnim, slowMo]);

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (isActive) {
      player.muted = muted;
      player.playbackRate = 1;
      try {
        player.play();
      } catch {
        /* ignore autoplay rejection */
      }
    } else {
      setSlowMo(false);
      try {
        player.playbackRate = 1;
        player.pause();
        player.currentTime = 0;
      } catch {
        /* ignore teardown error */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, player]);

  const handleTogglePlay = () => {
    if (slowMo) return;
    if (player.playing) {
      player.pause();
    } else {
      player.play();
    }
  };

  const handleSlowPressIn = () => {
    setSlowMo(true);
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    try {
      player.playbackRate = 0.5;
      if (!player.playing) player.play();
    } catch {
      /* ignore */
    }
  };

  const handleSlowPressOut = () => {
    if (!slowMo) return;
    setSlowMo(false);
    try {
      player.playbackRate = 1;
    } catch {
      /* ignore */
    }
  };

  // Magnetic hairline scrubber along bottom edge (Idea 3)
  const scrubPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => durationRef.current > 0,
        onMoveShouldSetPanResponder: (_, g) =>
          durationRef.current > 0 && Math.abs(g.dx) > 3,
        onPanResponderGrant: (e) => {
          scrubRef.current = true;
          setScrubbing(true);
          const dur = durationRef.current;
          const locX = e.nativeEvent.locationX;
          const ratio = Math.max(0, Math.min(1, locX / trackWidthRef.current));
          const target = ratio * dur;
          scrubStartXRef.current = locX;
          scrubStartTimeRef.current = target;
          setCurrentTime(target);
          if (Platform.OS !== 'web') {
            void Haptics.selectionAsync().catch(() => {});
          }
          try {
            player.currentTime = target;
          } catch {
            /* ignore */
          }
        },
        onPanResponderMove: (_, g) => {
          const dur = durationRef.current;
          if (dur <= 0) return;
          const nextX = scrubStartXRef.current + g.dx;
          const ratio = Math.max(0, Math.min(1, nextX / trackWidthRef.current));
          const target = ratio * dur;
          setCurrentTime(target);
          try {
            player.currentTime = target;
          } catch {
            /* ignore */
          }
        },
        onPanResponderRelease: () => {
          scrubRef.current = false;
          setScrubbing(false);
        },
        onPanResponderTerminate: () => {
          scrubRef.current = false;
          setScrubbing(false);
        },
      }),
    [player],
  );

  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const durationText = formatDuration(duration || item.duration);
  const badgeScale = badgeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.84, 1],
  });
  const slowScale = slowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });

  return (
    <View style={[styles.frame, { width: fitW, height: fitH }]}>
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="contain"
        surfaceType="textureView"
        allowsPictureInPicture={false}
        style={styles.video}
      />

      {/* Poster placeholder before first frame renders (P1-5) */}
      {posterUrl && !hasRenderedFrame ? (
        <Image
          source={{ uri: posterUrl }}
          contentFit="cover"
          style={styles.posterOverlay}
        />
      ) : null}

      {/* Center buffering spinner */}
      {buffering && isActive ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.bufferPill}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        </View>
      ) : null}

      {/* Left/center tap to play/pause; right-side long-press for 0.5x slow-mo dissection (Idea 3) */}
      <View style={styles.tapSplit}>
        <Pressable
          onPress={handleTogglePlay}
          accessibilityRole="button"
          accessibilityLabel={playing ? '暂停视频' : '播放视频'}
          style={styles.tapLeft}
        />
        <Pressable
          onPress={handleTogglePlay}
          onLongPress={handleSlowPressIn}
          onPressOut={handleSlowPressOut}
          delayLongPress={220}
          accessibilityRole="button"
          accessibilityLabel="长按 0.5 倍慢放拆解"
          style={styles.tapRight}
        />
      </View>

      {/* Play badge when paused */}
      <View pointerEvents="none" style={styles.centerOverlay}>
        <Animated.View
          style={[
            styles.playBadge,
            {
              opacity: badgeAnim,
              transform: [{ scale: badgeScale }],
            },
          ]}
        >
          <View style={styles.playIconOffset}>
            <Icon name="play" size={26} color="#FFFFFF" />
          </View>
        </Animated.View>
      </View>

      {/* Top 0.5x Slow-Mo Liquid Glass Indicator (Idea 3) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.slowMoPill,
          {
            opacity: slowAnim,
            transform: [{ scale: slowScale }],
          },
        ]}
      >
        <View style={styles.slowMoDot} />
        <Text style={[TYPE.micro, styles.slowMoText]}>0.5× 慢放拆解</Text>
      </Animated.View>

      {/* Bottom dark gradient scrim for crisp scrubber visibility on white UI videos */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.48)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.bottomScrim}
      />

      {/* Duration badge (bottom-left above scrubber) */}
      {durationText && !scrubbing ? (
        <View style={styles.durationPill} pointerEvents="none">
          <Text style={[TYPE.micro, MONO_FONT, styles.durationText]}>
            {durationText}
          </Text>
        </View>
      ) : null}

      {/* Mute / Unmute toggle (bottom-right above scrubber) */}
      <IconButton
        icon={muted ? 'volume-off' : 'volume-on'}
        iconSize={16}
        size={34}
        variant="darkGlass"
        palette={palette}
        accessibilityLabel={muted ? '取消静音' : '静音'}
        onPress={onToggleMuted}
        style={styles.muteBtn}
      />

      {/* Bottom Magnetic Hairline Scrubber (Idea 3 + P1-5) */}
      <View style={styles.scrubberHit} {...scrubPan.panHandlers}>
        {scrubbing ? (
          <View
            pointerEvents="none"
            style={[
              styles.timecodeTip,
              {
                left: Math.max(
                  8,
                  Math.min(fitW - 108, progress * (fitW - 20) - 42),
                ),
              },
            ]}
          >
            <Text style={[TYPE.micro, MONO_FONT, styles.durationText]}>
              {formatPreciseTime(currentTime)} / {formatPreciseTime(duration)}
            </Text>
          </View>
        ) : null}

        <View
          style={[
            styles.scrubberTrack,
            scrubbing && styles.scrubberTrackActive,
          ]}
        >
          <View
            style={[
              styles.scrubberFill,
              { width: `${Math.round(progress * 1000) / 10}%` },
            ]}
          />
        </View>
      </View>

      <View
        pointerEvents="none"
        style={[styles.borderOverlay, { borderColor: palette.hairline }]}
      />
    </View>
  );
}

export function FeedVideoPlayer({
  item,
  posterUrl,
  palette,
  isActive,
  shouldMountPlayer = true,
  muted,
  onToggleMuted,
  stageWidth,
  stageHeight,
}: {
  item: MediaItem;
  posterUrl?: string | null;
  palette: Palette;
  isActive: boolean;
  shouldMountPlayer?: boolean;
  muted: boolean;
  onToggleMuted: () => void;
  stageWidth: number;
  stageHeight: number;
}) {
  const ratio =
    item.width && item.height && item.width > 0 && item.height > 0
      ? item.width / item.height
      : 16 / 9;

  const maxW = Math.max(120, stageWidth - 32);
  const maxH = Math.max(120, stageHeight - 8);
  const fitW = Math.min(maxW, maxH * ratio);
  const fitH = fitW / ratio;

  // Off-screen frames render lightweight poster only to prevent decoder exhaustion (P1-5)
  if (!shouldMountPlayer) {
    const durationText = formatDuration(item.duration);
    return (
      <View
        style={[
          styles.frame,
          { width: fitW, height: fitH, backgroundColor: palette.surface },
        ]}
      >
        {posterUrl ? (
          <ProgressiveImage
            uri={posterUrl}
            palette={palette}
            contentFit="cover"
            style={styles.video}
          />
        ) : null}
        {durationText ? (
          <View style={styles.durationPill} pointerEvents="none">
            <Text style={[TYPE.micro, MONO_FONT, styles.durationText]}>
              {durationText}
            </Text>
          </View>
        ) : null}
        <View
          pointerEvents="none"
          style={[styles.borderOverlay, { borderColor: palette.hairline }]}
        />
      </View>
    );
  }

  return (
    <ActiveVideoSurface
      item={item}
      posterUrl={posterUrl}
      palette={palette}
      isActive={isActive}
      muted={muted}
      onToggleMuted={onToggleMuted}
      fitW={fitW}
      fitH={fitH}
    />
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000000',
  },
  borderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  video: {
    width: '100%',
    height: '100%',
  },
  posterOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  tapSplit: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 28,
    flexDirection: 'row',
  },
  tapLeft: {
    flex: 1,
  },
  tapRight: {
    flex: 1,
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bufferPill: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBadge: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconOffset: {
    marginLeft: 3,
  },
  slowMoPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(18, 18, 22, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.26)',
  },
  slowMoDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#30D158',
  },
  slowMoText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 52,
  },
  durationPill: {
    position: 'absolute',
    left: 10,
    bottom: 16,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(0, 0, 0, 0.54)',
  },
  durationText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  muteBtn: {
    position: 'absolute',
    right: 10,
    bottom: 14,
  },
  scrubberHit: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 26,
    justifyContent: 'flex-end',
    paddingHorizontal: 10,
    paddingBottom: 6,
  },
  timecodeTip: {
    position: 'absolute',
    bottom: 18,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(16, 16, 20, 0.82)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  scrubberTrack: {
    height: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    overflow: 'hidden',
  },
  scrubberTrackActive: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  scrubberFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
});
