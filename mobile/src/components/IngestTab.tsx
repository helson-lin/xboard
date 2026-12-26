import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';

import { fetchJobs, retryJob, submitDownload } from '../api';
import { MONO_FONT, RADIUS, SPACE, TYPE } from '../design/tokens';
import {
  extractTweetUrls,
  humanizeError,
  parseJobMeta,
  timeAgo,
} from '../format';
import type { Palette } from '../theme';
import type { ActiveRouteKind, Job, ServerProfile } from '../types';
import {
  BottomGlassScrim,
  Button,
  Chip,
  Divider,
  Icon,
  ScalePressable,
  ToggleSwitch,
} from './ui';

type JobFilter = 'all' | 'active' | 'failed' | 'done';

const JOB_FILTERS: { key: JobFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'active', label: '进行中' },
  { key: 'failed', label: '失败' },
  { key: 'done', label: '已完成' },
];

const WEB_INPUT_RESET =
  Platform.OS === 'web'
    ? ({ outlineStyle: 'none' } as unknown as TextStyle)
    : undefined;

function normalizeProgress(raw?: number | null): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const pct = raw > 0 && raw <= 1 ? raw * 100 : raw;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function formatStageLabel(
  stage?: string | null,
  message?: string | null,
): string | null {
  const s = (stage ?? '').trim().toLowerCase();
  if (s === 'fetch' || s === 'metadata' || s === 'info' || s === 'extract') {
    return '解析推文';
  }
  if (s === 'download' || s === 'downloading' || s === 'media') {
    return '下载媒体';
  }
  if (
    s === 'transcode' ||
    s === 'process' ||
    s === 'postprocess' ||
    s === 'ffmpeg'
  ) {
    return '处理媒体';
  }
  if (s === 'tag' || s === 'tagging' || s === 'ai') return '自动归类';
  if (s === 'upload' || s === 'r2' || s === 'sync') return '同步存储';
  if (message?.trim()) return message.trim();
  return null;
}

function jobStatusMeta(
  status: string,
  palette: Palette,
): { label: string; color: string } {
  switch (status) {
    case 'done':
      return { label: '已完成', color: palette.success };
    case 'running':
      return { label: '处理中', color: palette.info };
    case 'failed':
      return { label: '失败', color: palette.danger };
    default:
      return { label: '排队中', color: palette.subtle };
  }
}

function emptyFilterMessage(filter: JobFilter): string {
  switch (filter) {
    case 'failed':
      return '太棒了，暂无失败任务';
    case 'active':
      return '当前没有正在处理的任务';
    case 'done':
      return '暂无已完成的任务';
    default:
      return '暂无近期下载任务';
  }
}

export function IngestTab({
  palette,
  topInset,
  server,
  activeBaseUrl,
  activeRoute = 'lan',
  isFocused,
  onOpenTokenSettings,
  onOpenProfile,
  onOpenPost,
  onJobsQueued,
  onJobsCompleted,
  onToast,
  bottomClearance = 84,
}: {
  palette: Palette;
  topInset: number;
  server: ServerProfile;
  activeBaseUrl?: string;
  activeRoute?: ActiveRouteKind;
  isFocused: boolean;
  onOpenTokenSettings: () => void;
  onOpenProfile?: () => void;
  onOpenPost?: (postId: string | null, url: string) => void;
  onJobsQueued?: (jobIds: string[]) => void;
  onJobsCompleted?: () => void;
  onToast: (msg: string) => void;
  bottomClearance?: number;
}) {
  const effectiveBaseUrl = activeBaseUrl || server.baseUrl;
  const [rawUrls, setRawUrls] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [autoTag, setAutoTag] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobFilter, setJobFilter] = useState<JobFilter>('all');
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set());
  const [retryingAll, setRetryingAll] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [submitMsg, setSubmitMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const hasToken = Boolean(server.apiToken?.trim());
  const seenDoneIdsRef = useRef<Set<string> | null>(null);
  const submitMsgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsedUrls = useMemo(() => extractTweetUrls(rawUrls), [rawUrls]);
  const hasRawInput = rawUrls.trim().length > 0;

  useEffect(() => {
    return () => {
      if (submitMsgTimerRef.current) clearTimeout(submitMsgTimerRef.current);
    };
  }, []);

  const flashSubmitMsg = useCallback((msg: { ok: boolean; text: string }) => {
    if (submitMsgTimerRef.current) clearTimeout(submitMsgTimerRef.current);
    setSubmitMsg(msg);
    if (msg.ok) {
      submitMsgTimerRef.current = setTimeout(() => {
        setSubmitMsg(null);
      }, 3600);
    }
  }, []);

  const applyJobList = useCallback(
    (items: Job[]) => {
      setJobs(items);
      const doneIds = items.filter((j) => j.status === 'done').map((j) => j.id);
      if (seenDoneIdsRef.current === null) {
        seenDoneIdsRef.current = new Set(doneIds);
        return;
      }
      let hasNewDone = false;
      for (const id of doneIds) {
        if (!seenDoneIdsRef.current.has(id)) {
          seenDoneIdsRef.current.add(id);
          hasNewDone = true;
        }
      }
      if (hasNewDone) {
        onJobsCompleted?.();
      }
    },
    [onJobsCompleted],
  );

  const loadJobs = useCallback(
    async (asRefresh = false) => {
      if (!hasToken || !server.apiToken) return;
      if (asRefresh) setRefreshing(true);
      else setLoadingJobs(true);
      setJobsError(null);
      try {
        const items = await fetchJobs(effectiveBaseUrl, server.apiToken, 20);
        applyJobList(items);
      } catch (err) {
        setJobsError(err instanceof Error ? err.message : '加载任务失败');
      } finally {
        setLoadingJobs(false);
        setRefreshing(false);
      }
    },
    [hasToken, effectiveBaseUrl, server.apiToken, applyJobList],
  );

  useEffect(() => {
    seenDoneIdsRef.current = null;
  }, [server.id]);

  useEffect(() => {
    if (isFocused && hasToken) {
      void loadJobs(false);
    }
  }, [isFocused, hasToken, loadJobs]);

  const counts = useMemo(() => {
    let active = 0;
    let failed = 0;
    let done = 0;
    for (const j of jobs) {
      if (j.status === 'queued' || j.status === 'running') active += 1;
      else if (j.status === 'failed') failed += 1;
      else if (j.status === 'done') done += 1;
    }
    return { all: jobs.length, active, failed, done };
  }, [jobs]);

  const hasActiveJobs = counts.active > 0;

  // Auto-poll every 2.5s while any job is queued or running
  useEffect(() => {
    if (!isFocused || !hasToken || !hasActiveJobs || !server.apiToken) return;
    const timer = setInterval(() => {
      void fetchJobs(effectiveBaseUrl, server.apiToken!, 20)
        .then((items) => applyJobList(items))
        .catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, [
    isFocused,
    hasToken,
    hasActiveJobs,
    effectiveBaseUrl,
    server.apiToken,
    applyJobList,
  ]);

  const handlePaste = async () => {
    const clip = (await Clipboard.getStringAsync()).trim();
    if (!clip) {
      onToast('剪贴板为空');
      return;
    }
    const extracted = extractTweetUrls(clip);
    const toAppend = extracted.length > 0 ? extracted.join('\n') : clip;
    setRawUrls((prev) =>
      prev.trim() ? `${prev.trim()}\n${toAppend}` : toAppend,
    );
    setSubmitMsg(null);
  };

  const handleClearInput = () => {
    setRawUrls('');
    setSubmitMsg(null);
  };

  const handleSubmit = async () => {
    if (!server.apiToken) return;
    const trimmed = rawUrls.trim();
    if (!trimmed) {
      flashSubmitMsg({ ok: false, text: '请先粘贴至少一条 X / Twitter 链接' });
      return;
    }
    const lines =
      parsedUrls.length > 0
        ? parsedUrls
        : trimmed
            .replace(/,/g, '\n')
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
    setSubmitting(true);
    setSubmitMsg(null);
    try {
      const res = await submitDownload(
        effectiveBaseUrl,
        server.apiToken,
        lines,
        autoTag,
      );
      if (res.queued > 0) {
        setRawUrls(res.rejected.join('\n'));
        flashSubmitMsg({
          ok: true,
          text:
            res.rejected.length > 0
              ? `已提交 ${res.queued} 条，忽略 ${res.rejected.length} 条无效链接`
              : `已提交 ${res.queued} 条任务，完成后自动同步到画廊`,
        });
        if (res.job_ids?.length) {
          onJobsQueued?.(res.job_ids);
        }
        void loadJobs(false);
      } else {
        flashSubmitMsg({
          ok: false,
          text:
            parsedUrls.length === 0
              ? '未识别到有效的 X / Twitter 推文链接'
              : '提交失败，请检查链接格式',
        });
      }
    } catch (err) {
      flashSubmitMsg({
        ok: false,
        text: err instanceof Error ? err.message : '提交失败',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async (jobId: string) => {
    if (!server.apiToken || retryingIds.has(jobId)) return;
    setRetryingIds((prev) => new Set(prev).add(jobId));
    try {
      const res = await retryJob(effectiveBaseUrl, server.apiToken, jobId);
      onToast('已重新加入下载队列');
      if (res.job_id) onJobsQueued?.([res.job_id]);
      void loadJobs(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重试失败');
    } finally {
      setRetryingIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  };

  const handleRetryAllFailed = async () => {
    if (!server.apiToken || retryingAll) return;
    const failedJobs = jobs.filter((j) => j.status === 'failed');
    if (failedJobs.length === 0) return;
    setRetryingAll(true);
    const queuedIds: string[] = [];
    let okCount = 0;
    try {
      await Promise.all(
        failedJobs.map(async (j) => {
          try {
            const res = await retryJob(effectiveBaseUrl, server.apiToken!, j.id);
            okCount += 1;
            if (res.job_id) queuedIds.push(res.job_id);
          } catch {
            /* collect partial successes */
          }
        }),
      );
      if (okCount > 0) {
        onToast(`已重新提交 ${okCount} 条失败任务`);
        if (queuedIds.length) onJobsQueued?.(queuedIds);
        void loadJobs(false);
      } else {
        onToast('批量重试失败，请稍后再试');
      }
    } finally {
      setRetryingAll(false);
    }
  };

  const handleCopyJobUrl = async (url: string) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
        () => {},
      );
    }
    await Clipboard.setStringAsync(url);
    onToast('已复制推文链接');
  };

  const filteredJobs = useMemo(
    () =>
      jobs.filter((j) => {
        if (jobFilter === 'active') {
          return j.status === 'queued' || j.status === 'running';
        }
        if (jobFilter === 'failed') return j.status === 'failed';
        if (jobFilter === 'done') return j.status === 'done';
        return true;
      }),
    [jobs, jobFilter],
  );

  const submitLabel =
    parsedUrls.length > 0 ? `提交 (${parsedUrls.length})` : '提交入库';

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      {/* Unified Left-Aligned Display Header (matches DiscoverTab — P0-1) */}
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
            <Text style={[TYPE.titleLg, { color: palette.text }]}>入库</Text>
            {hasToken && counts.active > 0 ? (
              <Text
                style={[
                  TYPE.caption,
                  MONO_FONT,
                  styles.activeCountText,
                  { color: palette.info },
                ]}
              >
                {counts.active} 进行中
              </Text>
            ) : null}
          </View>

          <ScalePressable
            pressScale={0.95}
            haptic="selection"
            disabled={!onOpenProfile}
            onPress={onOpenProfile}
            accessibilityRole="button"
            accessibilityLabel={`当前服务器 ${server.name}，点击切换或设置`}
            contentStyle={[
              styles.serverBadge,
              { backgroundColor: palette.surface },
            ]}
          >
            <View
              style={[
                styles.serverDot,
                {
                  backgroundColor: hasToken ? palette.success : palette.subtle,
                },
              ]}
            />
            <Text
              numberOfLines={1}
              style={[TYPE.micro, MONO_FONT, { color: palette.muted }]}
            >
              {server.remoteUrl && activeRoute === 'remote'
                ? `穿透 · ${server.name}`
                : server.name}
            </Text>
          </ScalePressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          !hasToken && styles.bodyCentered,
          { paddingBottom: Math.max(SPACE.xxl, bottomClearance + SPACE.md) },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          hasToken ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadJobs(true)}
              tintColor={palette.muted}
            />
          ) : undefined
        }
      >
        {!hasToken ? (
          <View style={styles.readonlyCard}>
            <View
              style={[
                styles.readonlyIcon,
                { backgroundColor: palette.groupSurface },
              ]}
            >
              <Icon
                name="key"
                size={26}
                color={palette.text}
                strokeWidth={1.65}
              />
            </View>
            <Text style={[TYPE.headline, { color: palette.text }]}>
              当前为只读浏览模式
            </Text>
            <Text
              style={[
                TYPE.subhead,
                styles.readonlyDesc,
                { color: palette.muted },
              ]}
            >
              {
                '填写 API Token 后，即可直接粘贴 X 推文链接\n一键入库，并实时查看任务进度。'
              }
            </Text>
            <View
              style={[
                styles.stepsBox,
                { backgroundColor: palette.groupSurface },
              ]}
            >
              <View style={styles.stepRow}>
                <Text
                  style={[
                    TYPE.caption,
                    MONO_FONT,
                    styles.stepNum,
                    { color: palette.subtle },
                  ]}
                >
                  01
                </Text>
                <Text
                  style={[
                    TYPE.subhead,
                    styles.stepText,
                    { color: palette.muted },
                  ]}
                >
                  打开 Web 管理台 →{' '}
                  <Text style={[styles.stepStrong, { color: palette.text }]}>
                    「设置」
                  </Text>
                </Text>
              </View>
              <View style={styles.stepRow}>
                <Text
                  style={[
                    TYPE.caption,
                    MONO_FONT,
                    styles.stepNum,
                    { color: palette.subtle },
                  ]}
                >
                  02
                </Text>
                <Text
                  style={[
                    TYPE.subhead,
                    styles.stepText,
                    { color: palette.muted },
                  ]}
                >
                  在「
                  <Text style={[styles.stepStrong, { color: palette.text }]}>
                    API Token
                  </Text>
                  」栏生成或复制密钥
                </Text>
              </View>
              <View style={styles.stepRow}>
                <Text
                  style={[
                    TYPE.caption,
                    MONO_FONT,
                    styles.stepNum,
                    { color: palette.subtle },
                  ]}
                >
                  03
                </Text>
                <Text
                  style={[
                    TYPE.subhead,
                    styles.stepText,
                    { color: palette.muted },
                  ]}
                >
                  点击下方按钮粘贴并保存
                </Text>
              </View>
            </View>
            <Button
              label="去配置 API Token"
              accessibilityLabel="去配置 API Token"
              palette={palette}
              variant="primary"
              size="lg"
              fullWidth
              onPress={onOpenTokenSettings}
              style={styles.readonlyBtnSpacing}
            />
            {onOpenProfile ? (
              <Button
                label="切换已有服务器"
                accessibilityLabel="切换已有服务器"
                palette={palette}
                variant="ghost"
                size="sm"
                onPress={onOpenProfile}
              />
            ) : null}
          </View>
        ) : (
          <>
            {/* Full-Width Apple Inset Grouped Composer Card (P0-2) */}
            <View
              style={[
                styles.composerCard,
                { backgroundColor: palette.groupSurface },
              ]}
            >
              <View
                style={[
                  styles.urlInputBox,
                  {
                    backgroundColor: palette.bg,
                    borderColor: inputFocused
                      ? palette.focusBorder
                      : palette.dividerSubtle,
                  },
                ]}
              >
                <TextInput
                  value={rawUrls}
                  onChangeText={(v) => {
                    setRawUrls(v);
                    if (submitMsg && !submitMsg.ok) setSubmitMsg(null);
                  }}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  multiline
                  placeholder="粘贴 X 推文链接（支持多行或分享文案）…"
                  placeholderTextColor={palette.subtle}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="推文链接输入框"
                  style={[
                    MONO_FONT,
                    styles.urlInput,
                    WEB_INPUT_RESET,
                    { color: palette.text },
                  ]}
                />

                {hasRawInput ? (
                  <View
                    style={[
                      styles.parseBar,
                      { borderTopColor: palette.dividerSubtle },
                    ]}
                  >
                    <View style={styles.parseLeft}>
                      <View
                        style={[
                          styles.parseDot,
                          {
                            backgroundColor:
                              parsedUrls.length > 0
                                ? palette.success
                                : palette.danger,
                          },
                        ]}
                      />
                      <Text
                        style={[
                          TYPE.caption,
                          {
                            color:
                              parsedUrls.length > 0
                                ? palette.success
                                : palette.danger,
                          },
                        ]}
                      >
                        {parsedUrls.length > 0 ? (
                          <>
                            已识别{' '}
                            <Text style={MONO_FONT}>{parsedUrls.length}</Text>{' '}
                            条推文
                          </>
                        ) : (
                          '未识别到有效 X 链接'
                        )}
                      </Text>
                    </View>
                    <Pressable
                      onPress={handleClearInput}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="清空输入"
                    >
                      <Text style={[TYPE.caption, { color: palette.subtle }]}>
                        清空
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {/* Auto-Tag Option Row */}
              <View style={styles.optionRow}>
                <View style={styles.optionTextWrap}>
                  <Text
                    style={[
                      TYPE.subhead,
                      styles.optionTitle,
                      { color: palette.text },
                    ]}
                  >
                    自动归类
                  </Text>
                  <Text style={[TYPE.micro, { color: palette.subtle }]}>
                    自动识别主题标签与媒介类型
                  </Text>
                </View>
                <ToggleSwitch
                  value={autoTag}
                  onValueChange={setAutoTag}
                  palette={palette}
                  accessibilityLabel="自动归类"
                />
              </View>

              {submitMsg ? (
                <View
                  style={[
                    styles.msgBox,
                    {
                      backgroundColor: submitMsg.ok
                        ? palette.successSoft
                        : palette.dangerSoft,
                    },
                  ]}
                >
                  <Icon
                    name={submitMsg.ok ? 'check-circle' : 'alert-circle'}
                    size={14}
                    color={submitMsg.ok ? palette.success : palette.danger}
                  />
                  <Text
                    style={[
                      TYPE.caption,
                      styles.msgText,
                      {
                        color: submitMsg.ok ? palette.success : palette.danger,
                      },
                    ]}
                  >
                    {submitMsg.text}
                  </Text>
                </View>
              ) : null}

              <Divider palette={palette} variant="subtle" inset="none" />

              {/* Symmetrical Composer Action Row */}
              <View style={styles.composerActions}>
                <Button
                  label="粘贴剪贴板"
                  icon="clipboard"
                  palette={palette}
                  variant="secondary"
                  size="md"
                  onPress={() => void handlePaste()}
                />
                <Button
                  label={submitLabel}
                  palette={palette}
                  variant="primary"
                  size="md"
                  flex
                  loading={submitting}
                  disabled={!hasRawInput}
                  onPress={() => void handleSubmit()}
                />
              </View>
            </View>

            {/* Recent Jobs Management Section (P1-1 + P1-2 + P1-3) */}
            <View style={styles.activitySection}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleLeft}>
                  <Text
                    style={[
                      TYPE.caption,
                      styles.sectionTitle,
                      { color: palette.muted },
                    ]}
                  >
                    近期任务
                  </Text>
                  {hasActiveJobs ? (
                    <View style={styles.liveSyncBadge}>
                      <View
                        style={[
                          styles.liveSyncDot,
                          { backgroundColor: palette.info },
                        ]}
                      />
                      <Text style={[TYPE.micro, { color: palette.subtle }]}>
                        自动同步
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.sectionRightActions}>
                  {counts.failed >= 2 ? (
                    <ScalePressable
                      pressScale={0.94}
                      haptic="selection"
                      disabled={retryingAll}
                      onPress={() => void handleRetryAllFailed()}
                      hitSlop={6}
                      contentStyle={styles.headerActionBtn}
                    >
                      {retryingAll ? (
                        <ActivityIndicator
                          size="small"
                          color={palette.danger}
                        />
                      ) : (
                        <Text
                          style={[
                            TYPE.caption,
                            styles.retryAllText,
                            { color: palette.danger },
                          ]}
                        >
                          全部重试
                        </Text>
                      )}
                    </ScalePressable>
                  ) : null}

                  <ScalePressable
                    pressScale={0.92}
                    haptic="selection"
                    disabled={loadingJobs}
                    onPress={() => void loadJobs(false)}
                    hitSlop={6}
                    contentStyle={styles.headerActionBtn}
                  >
                    {loadingJobs && jobs.length > 0 ? (
                      <ActivityIndicator size="small" color={palette.muted} />
                    ) : (
                      <Icon name="refresh" size={14} color={palette.muted} />
                    )}
                    <Text style={[TYPE.caption, { color: palette.muted }]}>
                      刷新
                    </Text>
                  </ScalePressable>
                </View>
              </View>

              {/* Status Filter Chips with Live Counts & Semantic Dots (P1-3) */}
              <View style={styles.filterRow}>
                {JOB_FILTERS.map((f) => {
                  const cnt = counts[f.key];
                  const dotColor =
                    f.key === 'active' && cnt > 0
                      ? palette.info
                      : f.key === 'failed' && cnt > 0
                        ? palette.danger
                        : undefined;
                  return (
                    <Chip
                      key={f.key}
                      label={f.label}
                      count={jobs.length > 0 ? cnt : undefined}
                      dotColor={dotColor}
                      palette={palette}
                      selected={jobFilter === f.key}
                      selectedTone="solid"
                      onPress={() => setJobFilter(f.key)}
                    />
                  );
                })}
              </View>

              {/* Zero-Flicker Initial Loader / Error / Empty / Grouped Task Card (P0-3 + P1-1) */}
              {loadingJobs && jobs.length === 0 ? (
                <View
                  style={[
                    styles.groupCard,
                    styles.stateCard,
                    { backgroundColor: palette.groupSurface },
                  ]}
                >
                  <ActivityIndicator size="small" color={palette.muted} />
                </View>
              ) : jobsError && jobs.length === 0 ? (
                <View
                  style={[
                    styles.groupCard,
                    styles.stateCard,
                    { backgroundColor: palette.groupSurface },
                  ]}
                >
                  <Text
                    style={[
                      TYPE.subhead,
                      styles.emptyText,
                      { color: palette.danger },
                    ]}
                  >
                    {jobsError}
                  </Text>
                </View>
              ) : filteredJobs.length === 0 ? (
                <View
                  style={[
                    styles.groupCard,
                    styles.stateCard,
                    { backgroundColor: palette.groupSurface },
                  ]}
                >
                  <Text
                    style={[
                      TYPE.subhead,
                      styles.emptyText,
                      { color: palette.subtle },
                    ]}
                  >
                    {emptyFilterMessage(jobFilter)}
                  </Text>
                </View>
              ) : (
                <View
                  style={[
                    styles.groupCard,
                    { backgroundColor: palette.groupSurface },
                  ]}
                >
                  {filteredJobs.map((job, idx) => {
                    const st = jobStatusMeta(job.status, palette);
                    const meta = parseJobMeta(job.url);
                    const isLast = idx === filteredJobs.length - 1;
                    const isRunning = job.status === 'running';
                    const isDone = job.status === 'done';
                    const isFailed = job.status === 'failed';
                    const stageLabel = isRunning
                      ? formatStageLabel(job.stage, job.message)
                      : null;
                    const progress = isRunning
                      ? normalizeProgress(job.progress)
                      : null;
                    const isRetrying = retryingIds.has(job.id);
                    const canOpen = isDone && Boolean(onOpenPost);

                    return (
                      <View key={job.id}>
                        <ScalePressable
                          pressScale={canOpen ? 0.988 : 1}
                          haptic={canOpen ? 'selection' : 'none'}
                          onPress={
                            canOpen
                              ? () =>
                                  onOpenPost?.(job.post_id ?? null, job.url)
                              : undefined
                          }
                          onLongPress={() => void handleCopyJobUrl(job.url)}
                          delayLongPress={320}
                          accessibilityRole={canOpen ? 'button' : undefined}
                          accessibilityLabel={
                            canOpen
                              ? `查看 ${meta.author ?? meta.fallback} 的作品，长按复制链接`
                              : `${meta.author ?? meta.fallback} ${st.label}，长按复制链接`
                          }
                          contentStyle={styles.jobRow}
                        >
                          {/* Row 1: Indicator + Author First + Short ID + Relative Time */}
                          <View style={styles.jobTopRow}>
                            <View style={styles.statusSlot}>
                              {isRunning ? (
                                <ActivityIndicator
                                  size="small"
                                  color={palette.info}
                                  style={styles.miniSpinner}
                                />
                              ) : (
                                <View
                                  style={[
                                    styles.statusDot,
                                    { backgroundColor: st.color },
                                  ]}
                                />
                              )}
                            </View>

                            <View style={styles.jobAuthorGroup}>
                              <Text
                                numberOfLines={1}
                                style={[
                                  TYPE.callout,
                                  styles.jobAuthor,
                                  { color: palette.text },
                                ]}
                              >
                                {meta.author ?? meta.fallback}
                              </Text>
                              {meta.author && meta.shortId ? (
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    TYPE.micro,
                                    MONO_FONT,
                                    { color: palette.subtle },
                                  ]}
                                >
                                  {meta.shortId}
                                </Text>
                              ) : null}
                            </View>

                            {job.created_at ? (
                              <Text
                                numberOfLines={1}
                                style={[
                                  TYPE.micro,
                                  MONO_FONT,
                                  styles.jobTime,
                                  { color: palette.subtle },
                                ]}
                              >
                                {timeAgo(job.created_at)}
                              </Text>
                            ) : null}
                          </View>

                          {/* Row 2: Semantic Status / Stage / Progress % + Contextual Right Action */}
                          <View style={styles.jobSubRow}>
                            <View style={styles.jobStatusLine}>
                              <Text
                                numberOfLines={1}
                                style={[
                                  TYPE.caption,
                                  styles.jobStatusText,
                                  { color: st.color },
                                ]}
                              >
                                {st.label}
                                {stageLabel ? ` · ${stageLabel}` : ''}
                              </Text>
                              {progress !== null ? (
                                <Text
                                  style={[
                                    TYPE.micro,
                                    MONO_FONT,
                                    styles.progressPct,
                                    { color: palette.info },
                                  ]}
                                >
                                  {progress}%
                                </Text>
                              ) : null}
                            </View>

                            {isFailed ? (
                              <Button
                                label="重试"
                                palette={palette}
                                variant="secondary"
                                size="sm"
                                loading={isRetrying}
                                onPress={() => void handleRetry(job.id)}
                              />
                            ) : canOpen ? (
                              <Icon
                                name="chevron-right"
                                size={15}
                                color={palette.subtle}
                              />
                            ) : null}
                          </View>

                          {/* Row 3a: 2px Precision Progress Hairline for Active Running Job */}
                          {isRunning && progress !== null ? (
                            <View
                              style={[
                                styles.progressTrack,
                                { backgroundColor: palette.divider },
                              ]}
                            >
                              <View
                                style={[
                                  styles.progressFill,
                                  {
                                    backgroundColor: palette.info,
                                    width: `${Math.max(4, progress)}%`,
                                  },
                                ]}
                              />
                            </View>
                          ) : null}

                          {/* Row 3b: Soft Tinted Error Pill for Failed Job */}
                          {isFailed && job.error ? (
                            <View
                              style={[
                                styles.errorBox,
                                { backgroundColor: palette.dangerSoft },
                              ]}
                            >
                              <Text
                                numberOfLines={2}
                                style={[
                                  TYPE.caption,
                                  styles.errorText,
                                  { color: palette.danger },
                                ]}
                              >
                                {humanizeError(job.error)}
                              </Text>
                            </View>
                          ) : null}
                        </ScalePressable>

                        {!isLast ? (
                          <Divider
                            palette={palette}
                            variant="subtle"
                            inset="content"
                          />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <BottomGlassScrim palette={palette} height={bottomClearance + 14} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingBottom: SPACE.sm,
    zIndex: 10,
  },
  titleRow: {
    paddingHorizontal: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.md,
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACE.sm,
  },
  activeCountText: {
    paddingBottom: 1.5,
  },
  serverBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 196,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: RADIUS.full,
  },
  serverDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  body: {
    paddingTop: SPACE.xs,
    paddingBottom: SPACE.xxl,
  },
  bodyCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  readonlyCard: {
    paddingHorizontal: SPACE.xxl,
    paddingBottom: SPACE.xxxl,
    alignItems: 'center',
    gap: SPACE.md,
  },
  readonlyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readonlyDesc: {
    lineHeight: 21,
    textAlign: 'center',
  },
  stepsBox: {
    width: '100%',
    borderRadius: 14,
    paddingHorizontal: SPACE.lg,
    paddingVertical: 14,
    gap: SPACE.sm,
    marginTop: SPACE.xxs,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepNum: {
    width: 20,
    fontWeight: '600',
    paddingTop: 1,
  },
  stepText: {
    flex: 1,
  },
  stepStrong: {
    fontWeight: '600',
  },
  readonlyBtnSpacing: {
    marginTop: SPACE.xxs,
  },
  composerCard: {
    marginHorizontal: SPACE.lg,
    borderRadius: RADIUS.xl,
    padding: SPACE.md,
    gap: SPACE.md,
  },
  urlInputBox: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  urlInput: {
    width: '100%',
    minHeight: 84,
    maxHeight: 152,
    fontSize: 12.5,
    lineHeight: 20,
    paddingHorizontal: SPACE.md,
    paddingVertical: 10,
    textAlignVertical: 'top',
  },
  parseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  parseLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  parseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.md,
    paddingHorizontal: SPACE.xxs,
  },
  optionTextWrap: {
    flex: 1,
    gap: 1,
  },
  optionTitle: {
    fontWeight: '500',
  },
  msgBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: SPACE.md,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  msgText: {
    flex: 1,
  },
  composerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
  },
  activitySection: {
    paddingHorizontal: SPACE.lg,
    paddingTop: SPACE.xl,
    gap: SPACE.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
  },
  sectionTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
  },
  sectionTitle: {
    fontWeight: '600',
  },
  liveSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveSyncDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  sectionRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
  },
  headerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  retryAllText: {
    fontWeight: '500',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  groupCard: {
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
  },
  stateCard: {
    paddingVertical: SPACE.xxl,
    paddingHorizontal: SPACE.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    textAlign: 'center',
  },
  jobRow: {
    paddingHorizontal: SPACE.lg,
    paddingVertical: 13,
    gap: 5,
  },
  jobTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
  },
  statusSlot: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  miniSpinner: {
    transform: [{ scale: 0.65 }],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  jobAuthorGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    minWidth: 0,
  },
  jobAuthor: {
    flexShrink: 1,
  },
  jobTime: {
    flexShrink: 0,
  },
  jobSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
    paddingLeft: 22,
    minHeight: 20,
  },
  jobStatusLine: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  jobStatusText: {
    fontWeight: '500',
    flexShrink: 1,
  },
  progressPct: {
    fontWeight: '600',
    flexShrink: 0,
  },
  progressTrack: {
    marginLeft: 22,
    marginTop: 2,
    height: 2,
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 1,
  },
  errorBox: {
    marginLeft: 22,
    marginTop: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  errorText: {
    lineHeight: 17,
  },
});
