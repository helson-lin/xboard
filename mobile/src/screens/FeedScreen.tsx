import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  FlatList,
  type LayoutChangeEvent,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';

import {
  fetchJobs,
  fetchPosts,
  fetchTags,
  invalidateRouteCache,
  resolveServerEndpoint,
  submitDownload,
} from '../api';
import {
  BottomTabBar,
  type ClipboardPromptSpec,
  getBottomBarHeight,
} from '../components/BottomTabBar';
import { DetailModal } from '../components/DetailModal';
import { DiscoverTab } from '../components/DiscoverTab';
import { FeedSlide } from '../components/FeedSlide';
import { FilterSheet } from '../components/FilterSheet';
import { ImageLightbox } from '../components/ImageLightbox';
import { IngestTab } from '../components/IngestTab';
import { ProfileTab } from '../components/ProfileTab';
import {
  Chip,
  EmptyState,
  FeedStageSkeleton,
  FloatingLoadingPill,
  IconButton,
  prefetchImages,
  ToastBanner,
  TopProgressBar,
} from '../components/ui';
import {
  CONTROL_HEIGHT,
  MOTION,
  RADIUS,
  SPACE,
  TABULAR_NUMS,
  TYPE,
} from '../design/tokens';
import {
  DEFAULT_SORT,
  extractTweetUrls,
  humanizeError,
  sortMedia,
} from '../format';
import { downloadPostBundle, saveMediaItem } from '../saveMedia';
import type { Palette } from '../theme';
import type {
  ActiveRouteKind,
  AppConfig,
  Filters,
  MediaItem,
  Post,
  ServerProfile,
  TabKey,
  Tag,
  ThemeMode,
} from '../types';

const PAGE_SIZE = 24;
const SUBTAB_WIDTH = 50;
const SUBTAB_INDICATOR_W = 24;

const FEED_SUBTABS: { value: string | null; label: string }[] = [
  { value: null, label: '全部' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
];

export function FeedScreen({
  server,
  config,
  palette,
  onSelectServer,
  onAddServer,
  onUpdateServer,
  onDeleteServer,
  onChangeTheme,
  onChangeVideoMutedDefault,
}: {
  server: ServerProfile;
  config: AppConfig;
  palette: Palette;
  onSelectServer: (id: string) => void;
  onAddServer: (data: {
    name: string;
    baseUrl: string;
    remoteUrl?: string;
    apiToken?: string;
  }) => void;
  onUpdateServer: (
    id: string,
    data: {
      name: string;
      baseUrl: string;
      remoteUrl?: string;
      apiToken?: string;
    },
  ) => void;
  onDeleteServer: (id: string) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeVideoMutedDefault: (muted: boolean) => void;
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  // Lazy-mount + keep-alive visited tabs so drafts, forms, and scroll state never flash or reset (P0-3)
  const [visitedTabs, setVisitedTabs] = useState<Record<TabKey, boolean>>({
    feed: true,
    discover: false,
    ingest: false,
    profile: false,
  });

  const [posts, setPosts] = useState<Post[]>([]);
  const [total, setTotal] = useState(0);
  const [tags, setTags] = useState<Tag[]>([]);
  const [filters, setFilters] = useState<Filters>({
    tag: null,
    kind: null,
    q: '',
    author: null,
    sort: DEFAULT_SORT,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeBaseUrl, setActiveBaseUrl] = useState(server.baseUrl);
  const [activeRoute, setActiveRoute] = useState<ActiveRouteKind>('lan');
  const activeBaseUrlRef = useRef(server.baseUrl);
  activeBaseUrlRef.current = activeBaseUrl;
  const bottomBarSpace = getBottomBarHeight(insets.bottom);
  const [feedHeight, setFeedHeight] = useState(
    Math.max(400, windowHeight - insets.top - CONTROL_HEIGHT.header),
  );
  const [videoMuted, setVideoMuted] = useState(config.videoMutedDefault);

  // Interactive focus, scroll-breath, modals, lightbox & clipboard halo
  const [focusMode, setFocusMode] = useState(false);
  const [barRecessed, setBarRecessed] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [editServerId, setEditServerId] = useState<string | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    post: Post;
    mediaIndex: number;
  } | null>(null);
  const [lightboxTarget, setLightboxTarget] = useState<{
    post: Post;
    mediaIndex: number;
  } | null>(null);
  const [syncedMediaMap, setSyncedMediaMap] = useState<Record<string, number>>(
    {},
  );
  const [toast, setToast] = useState<{
    message: string;
    colorDot?: string | null;
  } | null>(null);
  const [clipboardPromptVisible, setClipboardPromptVisible] = useState(false);

  const feedRef = useRef<FlatList<Post>>(null);
  const discoverScrollRef = useRef<ScrollViewInstance>(null);
  const mediaIndexMap = useRef<Record<string, number>>({});
  const offsetRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jobPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingJobIdsRef = useRef<Set<string>>(new Set());
  const lastIngestedClipRef = useRef<string | null>(null);
  const selfCopiedAtRef = useRef(0);
  const lastSyncAtRef = useRef(0);
  const activeIndexRef = useRef(0);
  const lastOffsetYRef = useRef(0);

  // Native-driven scrollY for Idea 1 Scroll Depth interpolation
  const scrollY = useRef(new Animated.Value(0)).current;

  // Focus mode header hide animation (Idea 1)
  const focusAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(focusAnim, {
      toValue: focusMode ? 1 : 0,
      ...MOTION.spring.tab,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [focusAnim, focusMode]);

  // Spring underline for top Feed sub-tabs
  const activeSubIdx = Math.max(
    0,
    FEED_SUBTABS.findIndex((t) => t.value === filters.kind),
  );
  const subtabX = useRef(
    new Animated.Value(
      activeSubIdx * SUBTAB_WIDTH + (SUBTAB_WIDTH - SUBTAB_INDICATOR_W) / 2,
    ),
  ).current;

  useEffect(() => {
    const target =
      activeSubIdx * SUBTAB_WIDTH + (SUBTAB_WIDTH - SUBTAB_INDICATOR_W) / 2;
    Animated.spring(subtabX, {
      toValue: target,
      ...MOTION.spring.tab,
      useNativeDriver: MOTION.nativeDriver,
    }).start();
  }, [activeSubIdx, subtabX]);

  const showToast = useCallback((message: string, colorDot?: string | null) => {
    setToast({ message, colorDot });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
      if (jobPollTimerRef.current) clearInterval(jobPollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setVideoMuted(config.videoMutedDefault);
  }, [config.videoMutedDefault]);

  useEffect(() => {
    invalidateRouteCache(server.id);
    setActiveBaseUrl(server.baseUrl);
    setActiveRoute('lan');
  }, [server.id, server.baseUrl, server.remoteUrl]);

  const resolveActiveUrl = useCallback(
    async (forceReprobe = false): Promise<string> => {
      const { url, route } = await resolveServerEndpoint(server, forceReprobe);
      activeBaseUrlRef.current = url;
      setActiveBaseUrl(url);
      setActiveRoute(route);
      return url;
    },
    [server],
  );

  const silentSyncLatest = useCallback(
    async (notifyNew = false) => {
      try {
        const baseUrl = await resolveActiveUrl(false);
        const [page, tagItems] = await Promise.all([
          fetchPosts(baseUrl, filters, PAGE_SIZE, 0, server.apiToken),
          fetchTags(baseUrl, server.apiToken).catch(() => []),
        ]);
        lastSyncAtRef.current = Date.now();
        setPosts((prev) => {
          const prevHead = prev[0]?.id;
          const nextHead = page.items[0]?.id;
          if (notifyNew && (nextHead !== prevHead || page.total !== total)) {
            showToast('新入库已同步到画廊');
          }
          // Preserve paginated items beyond page 1 when head hasn't shifted drastically
          if (prev.length > PAGE_SIZE) {
            const freshIds = new Set(page.items.map((p) => p.id));
            const merged = [
              ...page.items,
              ...prev.filter((p) => !freshIds.has(p.id)),
            ];
            offsetRef.current = merged.length;
            return merged;
          }
          offsetRef.current = page.items.length;
          return page.items;
        });
        setTotal(page.total);
        if (tagItems.length > 0) setTags(tagItems);
      } catch {
        /* silent background sync failure is non-fatal */
      }
    },
    [resolveActiveUrl, server.apiToken, filters, total, showToast],
  );

  const trackIngestJobs = useCallback(
    (jobIds: string[]) => {
      if (!server.apiToken?.trim() || jobIds.length === 0) return;
      for (const id of jobIds) {
        pendingJobIdsRef.current.add(id);
      }
      if (jobPollTimerRef.current) return;

      let ticks = 0;
      const token = server.apiToken;
      const baseUrl = activeBaseUrlRef.current;

      jobPollTimerRef.current = setInterval(() => {
        ticks += 1;
        if (ticks > 45 || pendingJobIdsRef.current.size === 0) {
          if (jobPollTimerRef.current) {
            clearInterval(jobPollTimerRef.current);
            jobPollTimerRef.current = null;
          }
          pendingJobIdsRef.current.clear();
          return;
        }
        void fetchJobs(baseUrl, token, 25)
          .then((items) => {
            let anyDone = false;
            let failedMsg: string | null = null;
            for (const id of Array.from(pendingJobIdsRef.current)) {
              const job = items.find((j) => j.id === id);
              if (!job) continue;
              if (job.status === 'done') {
                pendingJobIdsRef.current.delete(id);
                anyDone = true;
              } else if (job.status === 'failed') {
                pendingJobIdsRef.current.delete(id);
                failedMsg = humanizeError(job.error);
              }
            }
            if (anyDone) {
              void silentSyncLatest(false);
              showToast('入库完成，已同步到画廊');
            } else if (failedMsg) {
              showToast(`入库失败：${failedMsg}`);
            }
            if (pendingJobIdsRef.current.size === 0 && jobPollTimerRef.current) {
              clearInterval(jobPollTimerRef.current);
              jobPollTimerRef.current = null;
            }
          })
          .catch(() => {});
      }, 2000);
    },
    [server.apiToken, server.baseUrl, silentSyncLatest, showToast],
  );

  // Foreground resume: check clipboard URL (iOS/Android) & silently refresh gallery if stale
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const handleResume = async () => {
      // Silently refresh gallery if >15s since last sync (e.g., downloaded on desktop Web)
      if (Date.now() - lastSyncAtRef.current > 15000) {
        invalidateRouteCache(server.id);
        void silentSyncLatest(false);
      }
      if (!server.apiToken?.trim()) return;
      // Avoid prompting right after user copied a link from inside XBoard itself
      if (Date.now() - selfCopiedAtRef.current < 8000) return;
      try {
        const hasUrl = await Clipboard.hasUrlAsync();
        if (!hasUrl) return;
        setClipboardPromptVisible(true);
        if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
        clipTimerRef.current = setTimeout(
          () => setClipboardPromptVisible(false),
          5000,
        );
      } catch {
        /* ignore clipboard access denial */
      }
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void handleResume();
      }
    });
    return () => sub.remove();
  }, [server.apiToken, silentSyncLatest]);

  const loadFirstPage = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const baseUrl = await resolveActiveUrl(isRefresh);
        const [page, tagItems] = await Promise.all([
          fetchPosts(baseUrl, filters, PAGE_SIZE, 0, server.apiToken),
          fetchTags(baseUrl, server.apiToken).catch(() => []),
        ]);
        lastSyncAtRef.current = Date.now();
        setPosts(page.items);
        setTotal(page.total);
        setTags(tagItems);
        offsetRef.current = page.items.length;
        setActiveIndex(0);
        activeIndexRef.current = 0;
        lastOffsetYRef.current = 0;
        scrollY.setValue(0);
        feedRef.current?.scrollToOffset({ offset: 0, animated: false });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : '无法连接后端服务，请检查地址',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [resolveActiveUrl, server.apiToken, filters, scrollY],
  );

  useEffect(() => {
    void loadFirstPage(false);
  }, [loadFirstPage]);

  // Prefetch next 2 slides + previous 1 slide artworks & avatars so swiping is instant
  useEffect(() => {
    if (posts.length === 0) return;
    const urls: (string | null | undefined)[] = [];
    for (const delta of [1, 2, -1]) {
      const p = posts[activeIndex + delta];
      if (!p) continue;
      const sorted = sortMedia(p);
      const first = sorted[0];
      if (first) {
        urls.push(first.kind === 'video' ? p.poster_url : first.url);
      } else if (p.poster_url) {
        urls.push(p.poster_url);
      }
      if (p.author_avatar) urls.push(p.author_avatar);
    }
    prefetchImages(urls);
  }, [posts, activeIndex]);

  const loadMore = useCallback(async () => {
    if (
      loadingMoreRef.current ||
      loading ||
      refreshing ||
      offsetRef.current >= total
    ) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchPosts(
        activeBaseUrlRef.current,
        filters,
        PAGE_SIZE,
        offsetRef.current,
        server.apiToken,
      );
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = [...prev, ...page.items.filter((p) => !seen.has(p.id))];
        offsetRef.current = next.length;
        return next;
      });
      setTotal(page.total);
    } catch {
      /* retry on next scroll */
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [server.apiToken, filters, loading, refreshing, total]);

  const handleFeedLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 100 && Math.abs(h - feedHeight) >= 1) {
      setFeedHeight(h);
    }
  };

  const syncIndex = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, posts.length - 1), next));
      if (clamped !== activeIndexRef.current) {
        activeIndexRef.current = clamped;
        setActiveIndex(clamped);
      }
    },
    [posts.length],
  );

  const handleFeedSettle = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (feedHeight <= 0 || posts.length === 0) return;
      const offsetY = e.nativeEvent.contentOffset.y;
      lastOffsetYRef.current = offsetY;
      syncIndex(Math.round(offsetY / feedHeight));
    },
    [feedHeight, posts.length, syncIndex],
  );

  const handleFeedScroll = useMemo(
    () =>
      Animated.event(
        [{ nativeEvent: { contentOffset: { y: scrollY } } }],
        {
          useNativeDriver: MOTION.nativeDriver,
          listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            lastOffsetYRef.current = e.nativeEvent.contentOffset.y;
          },
        },
      ),
    [scrollY],
  );

  const jumpFeedTo = useCallback(
    (idx: number, animated = false) => {
      const clamped = Math.max(0, Math.min(Math.max(0, posts.length - 1), idx));
      syncIndex(clamped);
      const targetOffset = clamped * feedHeight;
      lastOffsetYRef.current = targetOffset;
      if (!animated) {
        scrollY.setValue(targetOffset);
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          feedRef.current?.scrollToOffset({ offset: targetOffset, animated });
        });
      });
    },
    [posts.length, feedHeight, syncIndex, scrollY],
  );

  const switchTab = useCallback((tab: TabKey) => {
    setFocusMode(false);
    setBarRecessed(false);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
    setActiveTab(tab);
  }, []);

  const handleSelectTab = useCallback(
    (tab: TabKey) => {
      if (tab === activeTab) {
        if (tab === 'feed' && activeIndexRef.current > 0) {
          jumpFeedTo(0, true);
        } else if (tab === 'discover') {
          discoverScrollRef.current?.scrollTo({ y: 0, animated: true });
        }
        return;
      }
      switchTab(tab);
      if (tab === 'feed' && lastOffsetYRef.current > 0) {
        const restoreOffset = lastOffsetYRef.current;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            feedRef.current?.scrollToOffset({
              offset: restoreOffset,
              animated: false,
            });
          });
        });
      }
    },
    [activeTab, jumpFeedTo, switchTab],
  );

  const handleSelectDiscoverPost = useCallback(
    (idx: number) => {
      switchTab('feed');
      jumpFeedTo(idx, false);
    },
    [jumpFeedTo, switchTab],
  );

  const handleOpenIngestPost = useCallback(
    (postId: string | null, url: string) => {
      const idx = posts.findIndex(
        (p) => (postId && p.id === postId) || (url && p.url === url),
      );
      if (idx >= 0) {
        switchTab('feed');
        jumpFeedTo(idx, false);
        return;
      }
      void loadFirstPage(true);
      switchTab('feed');
    },
    [jumpFeedTo, loadFirstPage, posts, switchTab],
  );

  const handleMediaIndexChange = useCallback((postId: string, idx: number) => {
    mediaIndexMap.current[postId] = idx;
  }, []);

  const handleLightboxSyncMedia = useCallback(
    (postId: string, fullMediaIndex: number) => {
      mediaIndexMap.current[postId] = fullMediaIndex;
      setSyncedMediaMap((prev) =>
        prev[postId] === fullMediaIndex
          ? prev
          : { ...prev, [postId]: fullMediaIndex },
      );
    },
    [],
  );

  const handleToggleMuted = useCallback(() => {
    setVideoMuted((v) => !v);
  }, []);

  const handleSaveCurrent = useCallback(
    async (
      post: Post,
      mediaItem?: MediaItem | null,
      silent = false,
    ): Promise<boolean> => {
      const media = sortMedia(post);
      const target =
        mediaItem ??
        (media.length
          ? media[Math.min(mediaIndexMap.current[post.id] ?? 0, media.length - 1)]
          : null);
      if (!target) {
        if (!silent) showToast('该推文没有可保存的媒体文件');
        return false;
      }
      if (!silent) showToast('正在保存…');
      const res = await saveMediaItem(target, post.id);
      if (!silent) showToast(res.message);
      return res.ok;
    },
    [showToast],
  );

  const handleCopyLink = useCallback(
    async (post: Post) => {
      selfCopiedAtRef.current = Date.now();
      await Clipboard.setStringAsync(post.url);
      showToast('已复制原推文链接');
    },
    [showToast],
  );

  const handleSaveAll = useCallback(
    async (post: Post) => {
      const res = await downloadPostBundle(
        activeBaseUrlRef.current,
        post,
        server.apiToken,
      );
      showToast(res.message);
    },
    [server.apiToken, showToast],
  );

  const handleRandom = useCallback(() => {
    if (posts.length <= 1) return;
    const idx = Math.floor(Math.random() * posts.length);
    switchTab('feed');
    jumpFeedTo(idx, false);
  }, [posts.length, jumpFeedTo, switchTab]);

  const handleFilterAuthor = useCallback((handle: string) => {
    setFilters((f) => ({ ...f, author: handle }));
  }, []);

  const handleFilterTag = useCallback((tag: string) => {
    setFilters((f) => ({ ...f, tag: f.tag === tag ? null : tag }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({
      tag: null,
      kind: null,
      q: '',
      author: null,
      sort: DEFAULT_SORT,
    });
  }, []);

  const handleOpenTokenSettings = useCallback(() => {
    setEditServerId(server.id);
    switchTab('profile');
  }, [server.id, switchTab]);

  const handleClearInitialEdit = useCallback(() => {
    setEditServerId(null);
  }, []);

  const handleClipboardIngest = useCallback(async () => {
    setClipboardPromptVisible(false);
    if (!server.apiToken) return;
    try {
      const clip = (await Clipboard.getStringAsync()).trim();
      const urls = extractTweetUrls(clip);
      if (urls.length === 0) {
        showToast('剪贴板中未识别到有效的 X / Twitter 推文链接');
        return;
      }
      const key = urls.join('|');
      if (key === lastIngestedClipRef.current) {
        showToast('该推文刚刚已提交入库');
        return;
      }
      const res = await submitDownload(
        activeBaseUrlRef.current,
        server.apiToken,
        urls,
        true,
      );
      if (res.queued > 0) {
        lastIngestedClipRef.current = key;
        showToast('已加入下载队列，完成后将自动同步');
        if (res.job_ids?.length) {
          trackIngestJobs(res.job_ids);
        }
      } else {
        showToast('提交失败，请检查链接格式');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '入库失败');
    }
  }, [server.apiToken, server.baseUrl, showToast, trackIngestJobs]);

  const clipboardPrompt: ClipboardPromptSpec | null = clipboardPromptVisible
    ? {
        onIngest: () => void handleClipboardIngest(),
        onDismiss: () => setClipboardPromptVisible(false),
      }
    : null;

  const activeFilterCount =
    (filters.tag ? 1 : 0) +
    (filters.kind ? 1 : 0) +
    (filters.author ? 1 : 0) +
    (filters.q.trim() ? 1 : 0);

  // Secondary/hidden filters only — switching top "图片/视频" sub-tab should not light global blue dots (P0-4)
  const hasSecondaryFilters = Boolean(
    filters.tag ||
      filters.author ||
      filters.q.trim() ||
      filters.sort !== DEFAULT_SORT,
  );
  const hasDiscoverFilters = Boolean(
    filters.tag || filters.author || filters.q.trim(),
  );

  const secondaryFilterChip =
    filters.tag ||
    (filters.author ? `@${filters.author.replace(/^@/, '')}` : null) ||
    (filters.q.trim() ? filters.q.trim() : null);

  const headerOpacity = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
  });
  const headerShiftY = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -10],
  });

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={styles.content}>
        {/* Tab 1: Logo-Free Single-Row Header + Vertical Swipe Feed */}
        <View
          style={[
            styles.tabPane,
            activeTab !== 'feed' && styles.hiddenPane,
          ]}
        >
          <Animated.View
            pointerEvents={focusMode ? 'none' : 'auto'}
            style={[
              styles.headerWrap,
              {
                paddingTop: insets.top,
                backgroundColor: palette.glassBg,
                opacity: headerOpacity,
                transform: [{ translateY: headerShiftY }],
              },
            ]}
          >
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                {secondaryFilterChip ? (
                  <View style={styles.filterChipWrap}>
                    <Chip
                      label={secondaryFilterChip}
                      size="sm"
                      trailingIcon="close"
                      palette={palette}
                      onPress={clearFilters}
                    />
                  </View>
                ) : null}
              </View>

              {/* Center: Fixed-Slot Sub-Tabs with Spring Sliding Underline */}
              <View accessibilityRole="tablist" style={styles.subTabs}>
                {FEED_SUBTABS.map((tab) => {
                  const active = filters.kind === tab.value;
                  return (
                    <Pressable
                      key={tab.label}
                      onPress={() => {
                        if (active) {
                          jumpFeedTo(0, true);
                        } else {
                          setFilters((f) => ({ ...f, kind: tab.value }));
                        }
                      }}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`查看${tab.label}`}
                      style={styles.subTabItem}
                    >
                      <Text
                        style={[
                          TYPE.callout,
                          {
                            color: active ? palette.text : palette.subtle,
                            fontWeight: active ? '600' : '500',
                          },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
                <Animated.View
                  testID="feed-subtab-indicator"
                  pointerEvents="none"
                  style={[
                    styles.subTabIndicator,
                    {
                      backgroundColor: palette.text,
                      transform: [{ translateX: subtabX }],
                    },
                  ]}
                />
              </View>

              <View style={styles.headerRight}>
                <IconButton
                  icon="sliders"
                  palette={palette}
                  badgeDot={hasSecondaryFilters}
                  accessibilityLabel="筛选"
                  onPress={() => setFilterOpen(true)}
                />
              </View>
            </View>
          </Animated.View>

          {/* Feed Stage */}
          <View style={styles.feedArea} onLayout={handleFeedLayout}>
            {loading ? (
              <FeedStageSkeleton
                palette={palette}
                bottomInset={bottomBarSpace}
              />
            ) : error ? (
              <EmptyState
                palette={palette}
                icon="wifi-off"
                title="加载失败"
                subtitle={error}
                primaryAction={{
                  label: '重试',
                  onPress: () => void loadFirstPage(false),
                }}
                secondaryAction={{
                  label: '切换服务器',
                  onPress: () => switchTab('profile'),
                }}
              />
            ) : posts.length === 0 ? (
              <EmptyState
                palette={palette}
                icon="gallery"
                title="暂无匹配的设计灵感"
                subtitle={
                  activeFilterCount > 0
                    ? '尝试清空筛选条件查看全部收藏'
                    : '切到底部 + 粘贴推文链接开始收藏'
                }
                primaryAction={
                  activeFilterCount > 0
                    ? { label: '重置筛选', onPress: clearFilters }
                    : undefined
                }
              />
            ) : (
              <Animated.FlatList
                ref={feedRef}
                data={posts}
                keyExtractor={(item) => item.id}
                pagingEnabled
                disableIntervalMomentum
                directionalLockEnabled
                decelerationRate="fast"
                showsVerticalScrollIndicator={false}
                getItemLayout={(_, index) => ({
                  length: feedHeight,
                  offset: feedHeight * index,
                  index,
                })}
                windowSize={3}
                maxToRenderPerBatch={2}
                initialNumToRender={2}
                onScroll={handleFeedScroll}
                onMomentumScrollEnd={handleFeedSettle}
                onScrollEndDrag={handleFeedSettle}
                scrollEventThrottle={16}
                onEndReached={() => void loadMore()}
                onEndReachedThreshold={0.6}
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => void loadFirstPage(true)}
                    tintColor={palette.muted}
                  />
                }
                ListFooterComponent={
                  loadingMore ? (
                    <View style={styles.footerLoader}>
                      <ActivityIndicator size="small" color={palette.muted} />
                    </View>
                  ) : undefined
                }
                renderItem={({ item, index }) => (
                  <FeedSlide
                    post={item}
                    slideIndex={index}
                    syncedMediaIndex={syncedMediaMap[item.id]}
                    scrollY={scrollY}
                    width={windowWidth}
                    height={feedHeight}
                    bottomInset={bottomBarSpace}
                    palette={palette}
                    isActive={activeTab === 'feed' && index === activeIndex}
                    isNearby={
                      activeTab === 'feed' && Math.abs(index - activeIndex) <= 1
                    }
                    focusMode={focusMode && index === activeIndex}
                    muted={videoMuted}
                    onToggleMuted={handleToggleMuted}
                    tags={tags}
                    onMediaIndexChange={handleMediaIndexChange}
                    onFocusModeChange={setFocusMode}
                    onOpenLightbox={(post, idx) =>
                      setLightboxTarget({ post, mediaIndex: idx })
                    }
                    onOpenDetail={(post, idx) =>
                      setDetailTarget({ post, mediaIndex: idx })
                    }
                    onFilterAuthor={handleFilterAuthor}
                    onFilterTag={handleFilterTag}
                    onSaveCurrent={(post, media) =>
                      void handleSaveCurrent(post, media)
                    }
                    onCopyLink={(post) => void handleCopyLink(post)}
                  />
                )}
              />
            )}

            {/* Gallery Focus subtle pill hint (Idea 1) */}
            {focusMode ? (
              <View
                pointerEvents="none"
                style={[
                  styles.focusHint,
                  {
                    bottom: Math.max(SPACE.xl, insets.bottom + SPACE.sm),
                    backgroundColor: palette.glassBg,
                    borderColor: palette.hairline,
                  },
                ]}
              >
                <Text style={[TYPE.micro, { color: palette.muted }]}>
                  展厅静默态 · 松手恢复界面
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Tab 2: Lazy-Mounted Keep-Alive Discovery Masonry */}
        {visitedTabs.discover ? (
          <View
            style={[
              styles.tabPane,
              activeTab !== 'discover' && styles.hiddenPane,
            ]}
          >
            <DiscoverTab
              posts={posts}
              total={total}
              tags={tags}
              filters={filters}
              loading={loading}
              refreshing={refreshing}
              loadingMore={loadingMore}
              error={error}
              palette={palette}
              topInset={insets.top}
              onChangeFilters={setFilters}
              onRefresh={() => void loadFirstPage(true)}
              onLoadMore={() => void loadMore()}
              onSelectPost={handleSelectDiscoverPost}
              onSavePost={(post) => void handleSaveCurrent(post)}
              onRandom={handleRandom}
              onOpenFilterSheet={() => setFilterOpen(true)}
              onScrollDirectionChange={(down) =>
                setBarRecessed(activeTab === 'discover' && down)
              }
              scrollRef={discoverScrollRef}
              bottomClearance={bottomBarSpace}
            />
          </View>
        ) : null}

        {/* Tab 3: Lazy-Mounted Keep-Alive Ingest Composer & Activity */}
        {visitedTabs.ingest ? (
          <View
            style={[
              styles.tabPane,
              activeTab !== 'ingest' && styles.hiddenPane,
            ]}
          >
            <IngestTab
              palette={palette}
              topInset={insets.top}
              server={server}
              activeBaseUrl={activeBaseUrl}
              activeRoute={activeRoute}
              isFocused={activeTab === 'ingest'}
              onOpenTokenSettings={handleOpenTokenSettings}
              onOpenProfile={() => switchTab('profile')}
              onOpenPost={handleOpenIngestPost}
              onJobsQueued={trackIngestJobs}
              onJobsCompleted={() => void silentSyncLatest(false)}
              onToast={showToast}
              bottomClearance={bottomBarSpace}
            />
          </View>
        ) : null}

        {/* Tab 4: Lazy-Mounted Keep-Alive Profile & Server Management */}
        {visitedTabs.profile ? (
          <View
            style={[
              styles.tabPane,
              activeTab !== 'profile' && styles.hiddenPane,
            ]}
          >
            <ProfileTab
              palette={palette}
              topInset={insets.top}
              config={config}
              activeServer={server}
              activeRoute={activeRoute}
              initialEditServerId={editServerId}
              onClearInitialEdit={handleClearInitialEdit}
              onSelectServer={onSelectServer}
              onAddServer={onAddServer}
              onUpdateServer={onUpdateServer}
              onDeleteServer={onDeleteServer}
              onChangeTheme={onChangeTheme}
              onChangeVideoMutedDefault={onChangeVideoMutedDefault}
              bottomClearance={bottomBarSpace}
            />
          </View>
        ) : null}
      </View>

      {/* 2px Top Edge Sweeping Indeterminate Progress Beam */}
      <TopProgressBar
        visible={
          (loading || refreshing) &&
          (activeTab === 'feed' || activeTab === 'discover')
        }
        palette={palette}
        top={insets.top}
      />

      {/* Unobtrusive Corner `[ ◐ 加载中 ]` Status Pill */}
      <FloatingLoadingPill
        visible={
          loading && (activeTab === 'feed' || activeTab === 'discover')
        }
        label={server.remoteUrl ? '探测线路' : '加载中'}
        palette={palette}
        bottom={bottomBarSpace + 6}
      />

      {/* Floating Apple Liquid Glass Bottom Navigation Bar */}
      <BottomTabBar
        activeTab={activeTab}
        palette={palette}
        bottomInset={insets.bottom}
        hasActiveFilters={hasDiscoverFilters}
        hidden={focusMode}
        recessed={barRecessed}
        clipboardPrompt={clipboardPrompt}
        onSelect={handleSelectTab}
      />

      {/* Spring-Animated Toast Banner (supports color swatch dot) */}
      <ToastBanner
        message={toast?.message ?? null}
        colorDot={toast?.colorDot}
        palette={palette}
        top={insets.top + CONTROL_HEIGHT.header + SPACE.md}
      />

      {/* Fullscreen Tall/Zoom Image Lightbox (P0-1 + P0-2) */}
      <ImageLightbox
        visible={lightboxTarget !== null}
        post={lightboxTarget?.post ?? null}
        initialMediaIndex={lightboxTarget?.mediaIndex ?? 0}
        palette={palette}
        onClose={() => setLightboxTarget(null)}
        onSyncMediaIndex={handleLightboxSyncMedia}
        onSaveCurrent={(post, media) => handleSaveCurrent(post, media, true)}
      />

      {/* Detail & Filter Modals */}
      <DetailModal
        visible={detailTarget !== null}
        palette={palette}
        post={detailTarget?.post ?? null}
        mediaIndex={detailTarget?.mediaIndex ?? 0}
        tags={tags}
        onClose={() => setDetailTarget(null)}
        onFilterAuthor={handleFilterAuthor}
        onFilterTag={handleFilterTag}
        onSaveCurrent={(post, media) => void handleSaveCurrent(post, media)}
        onSaveAll={(post) => void handleSaveAll(post)}
        onToast={showToast}
      />

      <FilterSheet
        visible={filterOpen}
        palette={palette}
        filters={filters}
        tags={tags}
        onClose={() => setFilterOpen(false)}
        onApply={setFilters}
        onRandom={handleRandom}
      />
    </View>
  );
}

// Keep unused ScrollView import type safe if needed
export type _ScrollViewRef = ScrollView;

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  tabPane: {
    flex: 1,
  },
  hiddenPane: {
    display: 'none',
  },
  headerWrap: {
    zIndex: 10,
  },
  headerRow: {
    height: CONTROL_HEIGHT.header,
    paddingHorizontal: SPACE.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xs,
    minWidth: 0,
  },
  counter: {
    fontWeight: '600',
    flexShrink: 0,
    paddingLeft: 2,
  },
  filterChipWrap: {
    maxWidth: 74,
    flexShrink: 1,
  },
  subTabs: {
    width: SUBTAB_WIDTH * FEED_SUBTABS.length,
    height: CONTROL_HEIGHT.header,
    flexDirection: 'row',
    alignItems: 'stretch',
    position: 'relative',
  },
  subTabItem: {
    width: SUBTAB_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabIndicator: {
    position: 'absolute',
    bottom: 4,
    left: 0,
    width: SUBTAB_INDICATOR_W,
    height: 2,
    borderRadius: 1,
  },
  headerRight: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  feedArea: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  focusHint: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: SPACE.md,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footerLoader: {
    paddingVertical: SPACE.lg,
    alignItems: 'center',
  },
});
