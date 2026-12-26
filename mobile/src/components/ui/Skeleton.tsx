import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { RADIUS, SPACE } from '../../design/tokens';
import type { Palette } from '../../theme';
import { ShimmerSurface } from './ShimmerSurface';

/**
 * Gallery-proportioned directional-shimmer skeleton matching FeedSlide's exact
 * 16pt Swiss vertical grid. Paired with TopProgressBar + FloatingLoadingPill
 * so the stage stays completely unobstructed.
 */
export function FeedStageSkeleton({
  palette,
  bottomInset = 84,
}: {
  palette: Palette;
  bottomInset?: number;
}) {
  const { width, height } = useWindowDimensions();

  const maxW = Math.max(180, width - 32);
  const maxH = Math.max(240, height - bottomInset - 196);
  const frameW = Math.min(maxW, maxH * 0.78);
  const frameH = Math.round(frameW / 0.78);

  return (
    <View style={[styles.feedRoot, { backgroundColor: palette.bg }]}>
      <View style={styles.stageCenter}>
        <View
          style={[
            styles.artworkShell,
            {
              width: frameW,
              height: frameH,
              borderColor: palette.hairline,
            },
          ]}
        >
          <ShimmerSurface palette={palette} style={styles.fullFill} />
        </View>
      </View>

      {/* Editorial credit footer skeleton */}
      <View
        style={[
          styles.creditWrap,
          { paddingBottom: Math.max(14, bottomInset + 4) },
        ]}
      >
        <View style={styles.creditTopRow}>
          <View style={styles.creditAuthorLeft}>
            <ShimmerSurface palette={palette} style={styles.avatarCircle} />
            <ShimmerSurface
              palette={palette}
              style={[styles.bar, { width: 96, height: 12 }]}
            />
            <ShimmerSurface
              palette={palette}
              tone="subtle"
              style={[styles.bar, { width: 62, height: 10 }]}
            />
          </View>
          <View style={styles.creditRightDots}>
            <ShimmerSurface palette={palette} tone="subtle" style={styles.iconDot} />
            <ShimmerSurface palette={palette} tone="subtle" style={styles.iconDot} />
          </View>
        </View>
        <ShimmerSurface
          palette={palette}
          tone="subtle"
          style={[styles.bar, { width: '76%', height: 11 }]}
        />
      </View>
    </View>
  );
}

/**
 * Clamped 2-column directional-shimmer masonry skeleton matching DiscoverTab's
 * exact card geometry with delicate architectural card outlines.
 */
export function DiscoverMasonrySkeleton({
  palette,
  bottomClearance = 84,
}: {
  palette: Palette;
  bottomClearance?: number;
}) {
  const renderCard = (ratio: number, key: string) => (
    <View key={key} style={styles.masonryCard}>
      <View
        style={[
          styles.masonryThumb,
          {
            aspectRatio: ratio,
            borderColor: palette.hairline,
          },
        ]}
      >
        <ShimmerSurface palette={palette} style={styles.fullFill} />
      </View>
      <View style={styles.masonryMeta}>
        <ShimmerSurface palette={palette} style={styles.miniAvatar} />
        <ShimmerSurface
          palette={palette}
          tone="subtle"
          style={[styles.bar, { width: '60%', height: 10 }]}
        />
      </View>
    </View>
  );

  return (
    <View
      style={[
        styles.masonryRoot,
        { paddingBottom: Math.max(SPACE.xxl, bottomClearance) },
      ]}
    >
      <View style={styles.masonryCol}>
        {renderCard(0.78, 'l1')}
        {renderCard(1.12, 'l2')}
      </View>
      <View style={styles.masonryCol}>
        {renderCard(1.06, 'r1')}
        {renderCard(0.76, 'r2')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  feedRoot: {
    flex: 1,
    flexDirection: 'column',
  },
  stageCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: SPACE.xs,
  },
  artworkShell: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  fullFill: {
    width: '100%',
    height: '100%',
  },
  creditWrap: {
    paddingHorizontal: SPACE.lg,
    paddingTop: SPACE.xs,
    gap: 9,
  },
  creditTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
  },
  creditAuthorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  creditRightDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  iconDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  bar: {
    borderRadius: RADIUS.full,
  },
  masonryRoot: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: SPACE.md,
    paddingTop: SPACE.sm,
    gap: 10,
  },
  masonryCol: {
    flex: 1,
    gap: 14,
  },
  masonryCard: {
    gap: SPACE.xs,
  },
  masonryThumb: {
    width: '100%',
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  masonryMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  miniAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
});
