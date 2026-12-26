import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import { MONO_FONT, RADIUS, SPACE, TYPE } from '../design/tokens';
import {
  DEFAULT_SORT,
  formatCount,
  formatDuration,
  isVideoMedia,
  sortMedia,
  SYSTEM_TAGS,
} from '../format';
import type { Palette } from '../theme';
import type { Filters, Post, Tag } from '../types';
import {
  BottomGlassScrim,
  Button,
  Chip,
  DiscoverMasonrySkeleton,
  EmptyState,
  Icon,
  IconButton,
  ProgressiveImage,
  ScalePressable,
  SegmentedControl,
  TextField,
} from './ui';

const MEDIA_KINDS: { value: string | null; label: string }[] = [
  { value: null, label: '全部' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
];

const MIN_CARD_RATIO = 0.68;
const MAX_CARD_RATIO = 1.35;

function getClampedCardRatio(post: Post): number {
  const media = sortMedia(post);
  const first = media[0];
  const w = first?.width ?? post.width;
  const h = first?.height ?? post.height;
  if (w && h && w > 0 && h > 0) {
    return Math.max(MIN_CARD_RATIO, Math.min(MAX_CARD_RATIO, w / h));
  }
  return 0.92;
}

export function DiscoverTab({
  posts,
  total,
  tags,
  filters,
  loading,
  refreshing,
  loadingMore,
  error,
  palette,
  topInset,
  onChangeFilters,
  onRefresh,
  onLoadMore,
  onSelectPost,
  onSavePost,
  onRandom,
  onOpenFilterSheet,
  onScrollDirectionChange,
  scrollRef,
  bottomClearance = 84,
}: {
  posts: Post[];
  total: number;
  tags: Tag[];
  filters: Filters;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string | null;
  palette: Palette;
  topInset: number;
  onChangeFilters: (next: Filters) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSelectPost: (index: number) => void;
  onSavePost: (post: Post) => void;
  onRandom: () => void;
  onOpenFilterSheet: () => void;
  onScrollDirectionChange?: (scrollingDown: boolean) => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  bottomClearance?: number;
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [peekTarget, setPeekTarget] = useState<{
    post: Post;
    index: number;
  } | null>(null);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const lastScrollYRef = useRef(0);
  const recessedRef = useRef(false);

  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filtersRef.current.q) return;
    const timer = setTimeout(() => {
      onChangeFilters({ ...filtersRef.current, q: searchDraft });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchDraft, onChangeFilters]);

  const cardWidth = Math.max(
    120,
    Math.floor((windowWidth - SPACE.md * 2 - 10) / 2),
  );
  const topicTags = tags.filter(
    (t) => !SYSTEM_TAGS.has(t.name) && (t.count > 0 || filters.tag === t.name),
  );
  const hasFilters = Boolean(
    filters.tag || filters.kind || filters.author || filters.q.trim(),
  );

  // Distribute into balanced 2-column clamped masonry (0.68 ~ 1.35) (Idea 5)
  const columns = useMemo(() => {
    const left: { post: Post; index: number; ratio: number }[] = [];
    const right: { post: Post; index: number; ratio: number }[] = [];
    let leftH = 0;
    let rightH = 0;
    posts.forEach((post, index) => {
      const ratio = getClampedCardRatio(post);
      const estH = cardWidth / ratio + 34;
      if (leftH <= rightH) {
        left.push({ post, index, ratio });
        leftH += estH;
      } else {
        right.push({ post, index, ratio });
        rightH += estH;
      }
    });
    return { left, right };
  }, [posts, cardWidth]);

  const resetFilters = () => {
    setSearchDraft('');
    onChangeFilters({
      tag: null,
      kind: null,
      q: '',
      author: null,
      sort: DEFAULT_SORT,
    });
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const y = contentOffset.y;
    const dy = y - lastScrollYRef.current;
    lastScrollYRef.current = y;

    if (y <= 12 && recessedRef.current) {
      recessedRef.current = false;
      onScrollDirectionChange?.(false);
    } else if (dy > 8 && y > 40 && !recessedRef.current) {
      recessedRef.current = true;
      onScrollDirectionChange?.(true);
    } else if (dy < -8 && recessedRef.current) {
      recessedRef.current = false;
      onScrollDirectionChange?.(false);
    }

    if (contentSize.height - (y + layoutMeasurement.height) < 360) {
      onLoadMore();
    }
  };

  const handleOpenPeek = (post: Post, index: number) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
        () => {},
      );
    }
    setPeekTarget({ post, index });
  };

  const renderCard = ({
    post,
    index,
    ratio,
  }: {
    post: Post;
    index: number;
    ratio: number;
  }) => {
    const media = sortMedia(post);
    const first = media[0];
    const isVid = first ? isVideoMedia(first) : post.media_kind === 'video';
    const thumbUri = isVid ? post.poster_url : first?.url;
    const handle = post.author_handle?.replace(/^@/, '') || '';
    const authorLabel = post.author_name || (handle ? `@${handle}` : '未知');
    const dur = isVid ? formatDuration(post.duration ?? first?.duration) : '';

    const firstW = first?.width ?? post.width;
    const firstH = first?.height ?? post.height;
    const isUltraTall =
      Boolean(firstW && firstH && firstW > 0 && firstH > 0) &&
      firstW! / firstH! < 0.62;

    return (
      <ScalePressable
        key={post.id}
        pressScale={0.97}
        haptic="light"
        onPress={() => onSelectPost(index)}
        onLongPress={() => handleOpenPeek(post, index)}
        delayLongPress={280}
        accessibilityRole="button"
        accessibilityLabel={`查看作品 ${authorLabel}`}
        style={{ width: cardWidth }}
        contentStyle={styles.card}
      >
        <View
          style={[
            styles.thumbBox,
            {
              aspectRatio: ratio,
              backgroundColor: palette.surface,
            },
          ]}
        >
          {thumbUri ? (
            <ProgressiveImage
              uri={thumbUri}
              palette={palette}
              contentFit="cover"
              contentPosition={isUltraTall ? 'top' : 'center'}
              transition={180}
              style={styles.thumbImg}
            />
          ) : (
            <View style={styles.textPreview}>
              <Text
                numberOfLines={6}
                style={[
                  TYPE.caption,
                  styles.textPreviewBody,
                  { color: palette.text },
                ]}
              >
                {post.text || '（纯文字灵感）'}
              </Text>
            </View>
          )}

          {/* Subtle dark-mode softening veil so bright white UI cards don't glare (P1-2) */}
          {palette.isDark && thumbUri ? (
            <View pointerEvents="none" style={styles.darkSoftVeil} />
          ) : null}

          {media.length > 1 ? (
            <View style={styles.countBadge}>
              <Icon name="copy-stack" size={11.5} color="#FFFFFF" strokeWidth={1.75} />
              <Text style={[TYPE.micro, MONO_FONT, styles.badgeText]}>
                {media.length}
              </Text>
            </View>
          ) : null}

          {isVid ? (
            <View style={styles.videoBadge}>
              <Icon name="play" size={10} color="#FFFFFF" />
              {dur ? (
                <Text style={[TYPE.micro, MONO_FONT, styles.badgeText]}>
                  {dur}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View
            pointerEvents="none"
            style={[
              styles.thumbBorderOverlay,
              {
                borderColor: palette.isDark
                  ? 'rgba(255, 255, 255, 0.14)'
                  : palette.hairline,
              },
            ]}
          />
        </View>

        <View style={styles.metaLine}>
          <View style={styles.authorLeft}>
            {post.author_avatar ? (
              <Image
                source={{ uri: post.author_avatar }}
                contentFit="cover"
                style={[
                  styles.miniAvatar,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.hairline,
                  },
                ]}
              />
            ) : (
              <View
                style={[
                  styles.miniAvatar,
                  styles.miniAvatarFallback,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.hairline,
                  },
                ]}
              >
                <Text style={[styles.miniInitial, { color: palette.muted }]}>
                  {authorLabel.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <Text
              numberOfLines={1}
              style={[TYPE.caption, styles.authorText, { color: palette.text }]}
            >
              {authorLabel}
            </Text>
          </View>
          {(post.favorite_count ?? 0) > 0 ? (
            <View style={styles.likeWrap}>
              <Icon name="heart" size={11} color={palette.subtle} />
              <Text style={[TYPE.micro, MONO_FONT, { color: palette.subtle }]}>
                {formatCount(post.favorite_count)}
              </Text>
            </View>
          ) : null}
        </View>
      </ScalePressable>
    );
  };

  const peekMedia = peekTarget ? sortMedia(peekTarget.post)[0] : null;
  const peekUri = peekTarget
    ? peekMedia && isVideoMedia(peekMedia)
      ? peekTarget.post.poster_url
      : (peekMedia?.url ?? peekTarget.post.poster_url)
    : null;
  const peekRatio = peekTarget ? getClampedCardRatio(peekTarget.post) : 1;
  const peekW = Math.min(windowWidth - 48, 320);
  const peekH = Math.min(windowHeight * 0.56, peekW / peekRatio);

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      {/* Borderless Display Header (consistent across all 4 tabs — P1-3) */}
      <View
        style={[
          styles.header,
          {
            paddingTop: topInset + SPACE.xxs,
            backgroundColor: palette.glassBg,
          },
        ]}
      >
        <View style={styles.titleRow}>
          <View style={styles.titleLeft}>
            <Text style={[TYPE.titleLg, { color: palette.text }]}>发现</Text>
            <Text
              style={[
                TYPE.subhead,
                MONO_FONT,
                styles.titleCount,
                { color: palette.subtle },
              ]}
            >
              {total}
            </Text>
          </View>
          <View style={styles.titleActions}>
            <IconButton
              icon="shuffle"
              palette={palette}
              accessibilityLabel="随机浏览"
              onPress={onRandom}
            />
            <IconButton
              icon="sliders"
              palette={palette}
              badgeDot={hasFilters}
              accessibilityLabel="更多筛选"
              onPress={onOpenFilterSheet}
            />
          </View>
        </View>

        <View style={styles.searchRow}>
          <TextField
            palette={palette}
            borderless
            height={40}
            leadingIcon="search"
            clearable
            value={searchDraft}
            onChangeText={setSearchDraft}
            placeholder="搜索"
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() =>
              onChangeFilters({ ...filters, q: searchDraft })
            }
          />
        </View>

        {/* Unified 32px SegmentedControl + optional @author Chip + Faded Topic Rail */}
        <View style={styles.railWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
          >
            {filters.author ? (
              <Chip
                label={`@${filters.author.replace(/^@/, '')}`}
                palette={palette}
                selected
                selectedTone="solid"
                trailingIcon="close"
                onPress={() => onChangeFilters({ ...filters, author: null })}
              />
            ) : null}

            <SegmentedControl
              options={MEDIA_KINDS}
              value={filters.kind}
              onChange={(kind) => onChangeFilters({ ...filters, kind })}
              palette={palette}
              size="sm"
              compactWidth
            />

            {topicTags.map((t) => {
              const active = filters.tag === t.name;
              return (
                <Chip
                  key={t.name}
                  label={t.name}
                  palette={palette}
                  selected={active}
                  selectedTone="solid"
                  dotColor={t.color}
                  onPress={() =>
                    onChangeFilters({ ...filters, tag: active ? null : t.name })
                  }
                />
              );
            })}
          </ScrollView>
          <LinearGradient
            pointerEvents="none"
            colors={
              palette.isDark
                ? ['rgba(16, 16, 16, 0)', palette.bg]
                : ['rgba(255, 255, 255, 0)', palette.bg]
            }
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.railFade}
          />
        </View>
      </View>

      {/* Clamped 2-Column Masonry Gallery */}
      {loading && posts.length === 0 ? (
        <DiscoverMasonrySkeleton
          palette={palette}
          bottomClearance={bottomClearance}
        />
      ) : error && posts.length === 0 ? (
        <EmptyState
          palette={palette}
          icon="wifi-off"
          title="加载失败"
          subtitle={error}
          primaryAction={{ label: '重试', onPress: onRefresh }}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          palette={palette}
          icon="gallery"
          title="没有匹配的灵感"
          subtitle="换个关键词或标签试试"
          primaryAction={
            hasFilters
              ? { label: '重置筛选', onPress: resetFilters }
              : undefined
          }
        />
      ) : (
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={32}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={palette.muted}
            />
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(SPACE.xxl, bottomClearance + SPACE.md) },
          ]}
        >
          <View style={styles.masonryRow}>
            <View style={styles.masonryCol}>
              {columns.left.map(renderCard)}
            </View>
            <View style={styles.masonryCol}>
              {columns.right.map(renderCard)}
            </View>
          </View>

          {loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={palette.muted} />
            </View>
          ) : null}
        </ScrollView>
      )}

      <BottomGlassScrim palette={palette} height={bottomClearance + 14} />

      {/* Long-Press Peek & Quick-Save Overlay (Idea 5) */}
      <Modal
        visible={peekTarget !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPeekTarget(null)}
      >
        <Pressable
          style={styles.peekBackdrop}
          onPress={() => setPeekTarget(null)}
        >
          <BlurView
            intensity={45}
            tint="dark"
            blurMethod="dimezisBlurViewSdk31Plus"
            style={styles.peekBlur}
          />
          {peekTarget ? (
            <View style={styles.peekContent}>
              <View
                style={[
                  styles.peekCard,
                  {
                    width: peekW,
                    height: peekH,
                    backgroundColor: '#141416',
                  },
                ]}
              >
                {peekUri ? (
                  <ProgressiveImage
                    uri={peekUri}
                    palette={palette}
                    contentFit="cover"
                    contentPosition="top"
                    priority="high"
                    showCenterSpinner
                    darkBackdrop
                    style={styles.thumbImg}
                  />
                ) : null}
              </View>
              <View style={styles.peekActions}>
                <Button
                  label="保存原图"
                  icon="download"
                  palette={palette}
                  variant="primary"
                  size="md"
                  onPress={() => {
                    onSavePost(peekTarget.post);
                    setPeekTarget(null);
                  }}
                />
                <ScalePressable
                  pressScale={0.95}
                  haptic="selection"
                  onPress={() => {
                    const idx = peekTarget.index;
                    setPeekTarget(null);
                    onSelectPost(idx);
                  }}
                  contentStyle={styles.peekSecondaryBtn}
                >
                  <Text style={[TYPE.callout, { color: '#FFFFFF' }]}>
                    定位到刷设计
                  </Text>
                </ScalePressable>
              </View>
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingBottom: SPACE.sm,
    gap: 10,
  },
  titleRow: {
    paddingHorizontal: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACE.sm,
  },
  titleCount: {
    paddingBottom: 1.5,
  },
  titleActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xxs,
  },
  searchRow: {
    paddingHorizontal: SPACE.lg,
  },
  railWrap: {
    position: 'relative',
  },
  rail: {
    paddingHorizontal: SPACE.lg,
    paddingRight: SPACE.xxxl,
    gap: 7,
    alignItems: 'center',
  },
  railFade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 28,
  },
  listContent: {
    paddingHorizontal: SPACE.md,
    paddingTop: SPACE.sm,
  },
  masonryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  masonryCol: {
    flex: 1,
    gap: 14,
  },
  card: {
    gap: SPACE.xs,
  },
  thumbBox: {
    width: '100%',
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    position: 'relative',
  },
  darkSoftVeil: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.045)',
  },
  thumbBorderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  textPreview: {
    flex: 1,
    padding: SPACE.md,
    justifyContent: 'center',
  },
  textPreviewBody: {
    lineHeight: 18,
  },
  countBadge: {
    position: 'absolute',
    top: SPACE.sm,
    right: SPACE.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(0, 0, 0, 0.54)',
  },
  videoBadge: {
    position: 'absolute',
    left: SPACE.sm,
    bottom: SPACE.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(0, 0, 0, 0.54)',
  },
  badgeText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.xs,
    paddingHorizontal: 2,
  },
  authorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  miniAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
  },
  miniAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniInitial: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  authorText: {
    flex: 1,
    fontWeight: '600',
  },
  likeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    flexShrink: 0,
  },
  footerLoader: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  peekBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  peekBlur: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  peekContent: {
    alignItems: 'center',
    gap: SPACE.lg,
  },
  peekCard: {
    borderRadius: RADIUS.xl + 2,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  peekActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
  },
  peekSecondaryBtn: {
    height: 38,
    paddingHorizontal: 18,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(28, 28, 32, 0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
