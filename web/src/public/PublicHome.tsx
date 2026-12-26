import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUp,
  Columns3,
  Inbox,
  LayoutGrid,
  Loader2,
  Lock,
  Moon,
  RotateCcw,
  Search,
  Shuffle,
  Sun,
  X,
} from 'lucide-react'
import { motion } from 'motion/react'

import { XBoardLogo } from '@/components/agndex/logo'
import { useTheme } from '@/components/agndex/theme-provider'
import { MasonryGrid } from '@/components/board/MasonryGrid'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { DEFAULT_SORT, SORT_OPTIONS } from '@/lib/format'
import { publicApi } from '@/lib/publicApi'
import type { Post, SortKey, Tag } from '@/lib/types'
import { cn } from '@/lib/utils'
import { PublicGalleryCard, SYSTEM_TAGS } from './PublicGalleryCard'
import { PublicLightbox } from './PublicLightbox'
import { PublicSearchModal } from './PublicSearchModal'

const PAGE = 24

const MEDIA_LENS: { value: string | null; label: string }[] = [
  { value: null, label: '全部' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
]

const SKELETON_HEIGHTS = [
  'h-64',
  'h-80',
  'h-56',
  'h-72',
  'h-60',
  'h-76',
  'h-52',
  'h-68',
]

export default function PublicHome() {
  const { resolvedTheme, setTheme } = useTheme()
  const toast = useToast()
  const isDark = resolvedTheme === 'dark'

  const [posts, setPosts] = useState<Post[]>([])
  const [total, setTotal] = useState(0)
  const [tags, setTags] = useState<Tag[]>([])
  const [tag, setTag] = useState<string | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const [author, setAuthor] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [sort, setSort] = useState<SortKey>(DEFAULT_SORT)
  const [mode, setMode] = useState<'gallery' | 'wall'>('gallery')
  const [searchOpen, setSearchOpen] = useState(false)

  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [hasMore, setHasMore] = useState(false)

  const offsetRef = useRef(0)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const busyRef = useRef(false)

  const shortcutLabel = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Ctrl K'
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } })
        .userAgentData?.platform ||
      navigator.platform ||
      navigator.userAgent
    return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl K'
  }, [])

  const toggleMode = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'gallery' ? 'wall' : 'gallery'
      toast.info(next === 'wall' ? '已切换至纯图模式' : '已切换至画廊模式', {
        id: 'mode-switch',
      })
      return next
    })
  }, [toast])

  // Global keyboard shortcuts: Cmd/Ctrl+K or '/' for search, 'W' for Wall Mode.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]'),
      )
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
        return
      }
      if (typing || selected !== null || searchOpen) return
      if (e.key === '/') {
        e.preventDefault()
        setSearchOpen(true)
      } else if (e.key.toLowerCase() === 'w' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        toggleMode()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected, searchOpen, toggleMode])

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 260)
    return () => window.clearTimeout(t)
  }, [q])

  useEffect(() => {
    publicApi
      .tags()
      .then((res) => setTags(res.items))
      .catch(() => {})
  }, [])

  // First page fetch
  useEffect(() => {
    let alive = true
    busyRef.current = true
    setLoading(true)
    setError(null)
    publicApi
      .listPosts({ tag, kind, author, q: debouncedQ, sort }, PAGE, 0)
      .then((res) => {
        if (!alive) return
        setPosts(res.items)
        setTotal(res.total)
        offsetRef.current = res.items.length
        setHasMore(res.items.length < res.total)
        setSelected(null)
      })
      .catch((err) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : '加载失败')
      })
      .finally(() => {
        if (!alive) return
        setLoading(false)
        busyRef.current = false
      })
    return () => {
      alive = false
      busyRef.current = false
    }
  }, [tag, kind, author, debouncedQ, sort])

  const loadMore = useCallback(() => {
    if (busyRef.current || loading || !hasMore) return
    busyRef.current = true
    setLoadingMore(true)
    publicApi
      .listPosts({ tag, kind, author, q: debouncedQ, sort }, PAGE, offsetRef.current)
      .then((res) => {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id))
          return [...prev, ...res.items.filter((p) => !seen.has(p.id))]
        })
        offsetRef.current += res.items.length
        setHasMore(offsetRef.current < res.total)
      })
      .catch(() => {
        /* retry on next scroll intersection */
      })
      .finally(() => {
        setLoadingMore(false)
        busyRef.current = false
      })
  }, [tag, kind, author, debouncedQ, sort, loading, hasMore])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore()
      },
      { rootMargin: '600px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [loadMore])

  const tagColorMap = useMemo(() => {
    const m = new Map<string, string | undefined>()
    for (const t of tags) m.set(t.name, t.color ?? undefined)
    return m
  }, [tags])

  const tagColor = useCallback(
    (name: string) => tagColorMap.get(name),
    [tagColorMap],
  )

  const openPost = useCallback(
    (post: Post) => {
      const i = posts.findIndex((p) => p.id === post.id)
      if (i >= 0) {
        toast.dismissAll()
        setSelected(i)
      }
    },
    [posts, toast],
  )

  const openRandom = () => {
    if (!posts.length) return
    toast.dismissAll()
    const i = Math.floor(Math.random() * posts.length)
    setSelected(i)
  }

  const resetAll = () => {
    setTag(null)
    setKind(null)
    setAuthor(null)
    setQ('')
    setDebouncedQ('')
  }

  const topicTags = useMemo(
    () => tags.filter((t) => !SYSTEM_TAGS.has(t.name) && (t.count > 0 || tag === t.name)),
    [tags, tag],
  )

  const hasFilters = Boolean(tag || kind || author || q.trim())
  const hasSecondaryChips = Boolean(topicTags.length > 0 || author || q.trim())
  const showFilterBar = mode === 'gallery' || hasFilters

  const gridColumns =
    mode === 'wall'
      ? 'grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 2xl:grid-cols-5'
      : 'grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-8 2xl:grid-cols-5'

  return (
    <div className="public-gallery agndex-dashboard relative flex min-h-svh flex-col bg-background text-foreground">
      <h1 className="sr-only">XBoard 设计灵感画廊</h1>
      {/* 1. Clean 3-Column Glass Topbar */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-border/80 bg-white/85 backdrop-blur-xl dark:bg-[#0d0d0f]/82">
        <div className="mx-auto grid h-16 w-full max-w-[1680px] grid-cols-[auto_1fr_auto] items-center gap-3 px-4 sm:px-6 lg:grid-cols-[1fr_minmax(0,440px)_1fr] lg:px-10">
          {/* Left: Geometric Brand + Subtle Count Pill */}
          <div className="flex min-w-0 items-center gap-2.5">
            <a
              href="/"
              onClick={(e) => {
                if (hasFilters) {
                  e.preventDefault()
                  resetAll()
                }
              }}
              className="flex shrink-0 items-center gap-2 rounded-lg text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              aria-label="XBoard 灵感画廊"
            >
              <XBoardLogo className="size-5 shrink-0" />
              <span className="text-[17px] font-semibold leading-none tracking-[-0.025em]">
                XBoard
              </span>
            </a>
            {total > 0 ? (
              <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-secondary px-2 text-[11px] font-medium tabular-nums text-muted-foreground">
                {total}
              </span>
            ) : null}
          </div>

          {/* Center: Prominent Pill Search Trigger (desktop) */}
          <div className="hidden justify-center lg:flex">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="搜索藏品"
              className="flex h-10 w-full max-w-[420px] items-center gap-2.5 rounded-full bg-secondary/90 px-4 text-left text-[13px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
            >
              <Search className="size-4 shrink-0 text-subtle" />
              <span className={cn('min-w-0 flex-1 truncate', q.trim() && 'font-medium text-foreground')}>
                {q.trim() || '搜索设计、动效、作者…'}
              </span>
              <kbd className="shrink-0 rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] text-subtle ring-1 ring-black/[0.06] dark:bg-white/[0.08] dark:ring-white/[0.08]">
                {shortcutLabel}
              </kbd>
            </button>
          </div>

          {/* Right: Mobile Search + Random + Gallery/Wall Toggle + Theme + Admin */}
          <div className="flex shrink-0 items-center justify-self-end gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="搜索藏品"
              title={`搜索 (${shortcutLabel})`}
              className="flex size-9 items-center justify-center rounded-full bg-secondary/80 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 lg:hidden"
            >
              <Search className="size-4" />
            </button>

            <button
              type="button"
              onClick={openRandom}
              disabled={!posts.length}
              aria-label="随机灵感"
              title="随机灵感"
              className="hidden size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:opacity-35 sm:flex"
            >
              <Shuffle className="size-4" />
            </button>

            <button
              type="button"
              onClick={toggleMode}
              aria-label={mode === 'gallery' ? '切换纯图模式' : '切换画廊模式'}
              title={mode === 'gallery' ? '纯图模式 (W)' : '画廊模式 (W)'}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 sm:px-3',
                mode === 'wall'
                  ? 'bg-secondary text-foreground ring-1 ring-inset ring-black/[0.10] dark:bg-white/[0.12] dark:ring-white/[0.14]'
                  : 'bg-secondary/80 text-foreground hover:bg-secondary',
              )}
            >
              {mode === 'wall' ? (
                <LayoutGrid className="size-3.5" />
              ) : (
                <Columns3 className="size-3.5" />
              )}
              <span className="hidden sm:inline">
                {mode === 'wall' ? '画廊' : '纯图'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
              title={isDark ? '切换到浅色模式' : '切换到深色模式'}
              className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>

            <a
              href="/admin"
              aria-label="进入管理台"
              title="管理台"
              className="flex size-9 items-center justify-center rounded-full text-subtle transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
            >
              <Lock className="size-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* 2. Sticky Minimal Filter & Lens Bar */}
      {showFilterBar ? (
        <div className="sticky top-16 z-20 border-b border-border/70 bg-white/88 backdrop-blur-xl dark:bg-[#0d0d0f]/86">
          <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-2 px-4 py-2.5 sm:px-6 md:flex-row md:items-center md:gap-3 lg:px-10">
            {/* Row 1 (always visible): Media Lens Pills + Mobile Sort */}
            <div className="flex shrink-0 items-center justify-between gap-2 md:justify-start">
              <nav
                aria-label="媒介筛选"
                className="flex items-center rounded-full bg-secondary/90 p-1"
              >
                {MEDIA_LENS.map((lens) => {
                  const active = kind === lens.value
                  return (
                    <button
                      key={lens.label}
                      type="button"
                      onClick={() => setKind(lens.value)}
                      className={cn(
                        'relative inline-flex h-7 items-center rounded-full px-3.5 text-[12.5px] transition-colors',
                        active
                          ? 'font-medium text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="public-kind-indicator"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="absolute inset-0 rounded-full bg-card shadow-[0_1px_3px_rgba(0,0,0,0.08)] ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
                        />
                      ) : null}
                      <span className="relative z-10">{lens.label}</span>
                    </button>
                  )
                })}
              </nav>

              <div className="md:hidden">
                <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                  <SelectTrigger
                    className="h-8.5 w-auto min-w-[112px] shrink-0 rounded-full border-border bg-card text-xs"
                    aria-label="排序"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="agndex-dashboard public-gallery">
                    {SORT_OPTIONS.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Topics & Active Filter Chips (hidden on mobile when empty) */}
            {hasSecondaryChips ? (
              <>
                <span className="hidden h-4 w-px shrink-0 bg-border md:block" aria-hidden="true" />
                <div
                  className="no-scrollbar scroll-fade-x flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-7"
                  aria-label="主题筛选"
                >
                  {topicTags.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setTag(null)}
                        className={cn(
                          'inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[12.5px] font-medium transition-colors',
                          tag === null
                            ? 'bg-secondary font-semibold text-foreground ring-1 ring-inset ring-black/[0.08] dark:bg-white/[0.12] dark:ring-white/[0.14]'
                            : 'bg-secondary/65 text-muted-foreground hover:bg-secondary hover:text-foreground',
                        )}
                      >
                        全部主题
                      </button>

                      {topicTags.map((t) => {
                        const active = tag === t.name
                        return (
                          <button
                            key={t.name}
                            type="button"
                            onClick={() => setTag(active ? null : t.name)}
                            className={cn(
                              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors',
                              active
                                ? 'bg-primary font-medium text-primary-foreground'
                                : 'bg-secondary/65 text-muted-foreground hover:bg-secondary hover:text-foreground',
                            )}
                          >
                            <span
                              className="size-1.5 rounded-full"
                              style={{
                                backgroundColor: active
                                  ? 'currentColor'
                                  : (t.color ?? 'var(--foreground)'),
                              }}
                            />
                            <span>{t.name}</span>
                            <span
                              className={cn(
                                'text-[11px] tabular-nums',
                                active ? 'opacity-75' : 'text-subtle',
                              )}
                            >
                              {t.count}
                            </span>
                          </button>
                        )
                      })}
                    </>
                  ) : null}

                  {author ? (
                    <button
                      type="button"
                      onClick={() => setAuthor(null)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <span>@{author}</span>
                      <X className="size-3" />
                    </button>
                  ) : null}

                  {q.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQ('')
                        setDebouncedQ('')
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-secondary px-3 text-xs font-medium text-foreground ring-1 ring-inset ring-border-strong transition-colors hover:bg-border"
                    >
                      <Search className="size-3 text-subtle" />
                      <span className="max-w-[120px] truncate">{q.trim()}</span>
                      <X className="size-3 text-subtle" />
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="hidden flex-1 md:block" />
            )}

            {/* Desktop Right Cluster: Reset + Sort */}
            <div className="hidden shrink-0 items-center gap-2 md:flex">
              {hasFilters ? (
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <RotateCcw className="size-3" />
                  重置
                </button>
              ) : null}

              <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                <SelectTrigger
                  className="h-8.5 w-auto min-w-[116px] rounded-full border-border bg-card text-xs"
                  aria-label="排序"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="agndex-dashboard public-gallery">
                  {SORT_OPTIONS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      ) : null}

      {/* 3. Pure White Masonry Canvas */}
      <main
        className={cn(
          'relative z-10 mx-auto w-full max-w-[1680px] flex-1 pb-12',
          mode === 'wall'
            ? 'px-3 pt-3.5'
            : 'px-4 pt-6 sm:px-6 lg:px-10',
        )}
      >
        {error ? (
          <div className="mb-6 flex items-start gap-2 rounded-xl border border-destructive/35 bg-destructive/10 p-3.5 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {loading && posts.length === 0 ? (
          <div className={cn('grid', gridColumns)}>
            {SKELETON_HEIGHTS.map((h, i) => (
              <div key={i} className="flex flex-col gap-2.5">
                <Skeleton className={cn(h, 'w-full', mode === 'wall' ? 'rounded-xl' : 'rounded-2xl')} />
                {mode === 'gallery' ? (
                  <>
                    <Skeleton className="h-3.5 w-3/4 rounded-md" />
                    <Skeleton className="h-3 w-1/2 rounded-md" />
                  </>
                ) : null}
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-secondary/35 py-28 text-center">
            <Inbox className="size-8 text-subtle" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {hasFilters ? '没有匹配的收藏' : '这里还没有公开的收藏'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {hasFilters
                  ? '试试切换筛选条件或清空关键词'
                  : '在管理台归档推文后会自动展示在这里'}
              </p>
            </div>
            {hasFilters ? (
              <button
                type="button"
                onClick={resetAll}
                className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <RotateCcw className="size-3.5" />
                重置筛选
              </button>
            ) : null}
          </div>
        ) : (
          <MasonryGrid columnsClassName={gridColumns}>
            {posts.map((post, i) => (
              <PublicGalleryCard
                key={post.id}
                post={post}
                index={i}
                mode={mode}
                onOpen={openPost}
                onFilterAuthor={(h) => setAuthor(h)}
                onFilterTag={(t) => setTag((prev) => (prev === t ? null : t))}
                tagColor={tagColor}
              />
            ))}
          </MasonryGrid>
        )}

        <div ref={sentinelRef} className="h-px" aria-hidden="true" />

        {loadingMore ? (
          <div className="mt-10 flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            正在加载更多收藏…
          </div>
        ) : null}
      </main>

      {/* 4. Minimal Footer */}
      <footer className="relative z-10 border-t border-border/70 bg-background">
        <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-10">
          <span className="tabular-nums">
            <span className="font-semibold text-foreground">XBoard</span> · 共 {total} 件收藏
          </span>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
            >
              <ArrowUp className="size-3.5" />
              回到顶部
            </button>
            <a
              href="/admin"
              className="transition-colors hover:text-foreground"
            >
              管理台
            </a>
          </div>
        </div>
      </footer>

      <PublicSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        value={q}
        onChange={setQ}
        kind={kind}
        onKind={setKind}
        tags={topicTags}
        onPickTag={(name) => setTag(name)}
        recentPosts={posts.slice(0, 4)}
        matchCount={total}
        onOpenPost={openPost}
      />

      <PublicLightbox
        posts={posts}
        total={total}
        index={selected ?? 0}
        open={selected !== null}
        onClose={() => setSelected(null)}
        onNavigate={(i) => setSelected(i)}
        onFilterAuthor={(h) => setAuthor(h)}
        onFilterTag={(t) => setTag(t)}
        tagColor={tagColor}
        hasMore={hasMore}
        onLoadMore={loadMore}
      />
    </div>
  )
}
