import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RefObject, UIEvent } from 'react'
import {
  BadgeCheck,
  Check,
  Download,
  ExternalLink,
  Heart,
  Link2,
  MessageCircle,
  RotateCcw,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'

import { MediaShelfStrip } from '@/components/board/MediaShelfStrip'
import { VideoPlayer } from '@/components/board/VideoPlayer'
import { ZoomableImage, type ImageZoomHandle } from '@/components/board/ZoomableImage'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { triggerPublicDownload } from '@/lib/api'
import {
  formatCount,
  formatDate,
  formatDuration,
  formatSize,
  isVideoMedia,
} from '@/lib/format'
import type { MediaItem, Post } from '@/lib/types'
import { cn } from '@/lib/utils'
import { SYSTEM_TAGS } from './PublicGalleryCard'

const NOOP_SCALE = () => {}

function sortMedia(post: Post): MediaItem[] {
  return post.media?.length
    ? [...post.media].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    : [...(post.videos ?? []), ...(post.images ?? [])]
}

async function copyUrl(url: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(url)
      return true
    } catch {
      /* fallback below */
    }
  }
  try {
    const el = document.createElement('textarea')
    el.value = url
    el.setAttribute('readonly', '')
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.select()
    const ok = document.execCommand('copy')
    el.remove()
    return ok
  } catch {
    return false
  }
}

function getMetaParts(post: Post, media: MediaItem[], currentMedia: MediaItem | null): string[] {
  const specText = (() => {
    if (currentMedia?.width && currentMedia?.height) {
      return `${currentMedia.width} × ${currentMedia.height}`
    }
    if (post.width && post.height) {
      return `${post.width} × ${post.height}`
    }
    if (media.length > 1) return `${media.length} 项媒体`
    return post.media_kind === 'video' ? '视频' : post.media_kind === 'image' ? '原图' : '纯文字'
  })()

  const sizeParts: string[] = []
  const sz = post.total_size ?? post.size_bytes ?? 0
  if (sz > 0) sizeParts.push(formatSize(sz))
  if (post.duration) sizeParts.push(formatDuration(post.duration))
  const sizeDurationText = sizeParts.join(' · ')

  return [
    specText !== '—' ? specText : null,
    sizeDurationText || null,
    post.created_at ? formatDate(post.created_at) : null,
  ].filter((v): v is string => Boolean(v))
}

function MetadataRow({
  post,
  parts,
  className,
}: {
  post: Post
  parts: string[]
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-subtle sm:text-[11.5px]',
        className,
      )}
    >
      {parts.length > 0 ? (
        <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {parts.map((part, i) => (
            <span key={`${part}-${i}`} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              {i > 0 ? <span aria-hidden="true" className="opacity-40">·</span> : null}
              <span>{part}</span>
            </span>
          ))}
        </span>
      ) : null}
      <span className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap">
        <span className="inline-flex items-center gap-1">
          <Heart className="size-3" />
          {formatCount(post.favorite_count ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageCircle className="size-3" />
          {formatCount(post.reply_count ?? 0)}
        </span>
      </span>
    </div>
  )
}

function MobileFeedSlide({
  post,
  isActive,
  zoomLocked,
  videoMuted,
  onMutedChange,
  zoomRef,
  onZoomChange,
  onOpenDetail,
  onFilterAuthor,
  onFilterTag,
  onClose,
  tagColor,
}: {
  post: Post
  isActive: boolean
  zoomLocked: boolean
  videoMuted: boolean
  onMutedChange: (muted: boolean) => void
  zoomRef: RefObject<ImageZoomHandle | null>
  onZoomChange: (scale: number) => void
  onOpenDetail: () => void
  onFilterAuthor: (handle: string) => void
  onFilterTag: (tag: string) => void
  onClose: () => void
  tagColor: (name: string) => string | undefined
}) {
  const [mediaIndex, setMediaIndex] = useState(0)
  const carouselRef = useRef<HTMLDivElement>(null)
  const captionRef = useRef<HTMLParagraphElement>(null)
  const [captionTruncated, setCaptionTruncated] = useState(false)

  const media = useMemo(() => sortMedia(post), [post])
  const safeMediaIndex = media.length ? Math.min(mediaIndex, media.length - 1) : 0
  const currentMedia = media.length ? media[safeMediaIndex] : null
  const handle = post.author_handle?.replace(/^@/, '') || null
  const topicTags = useMemo(
    () => (post.tags ?? []).filter((t) => !SYSTEM_TAGS.has(t)),
    [post.tags],
  )
  const metaParts = useMemo(
    () => getMetaParts(post, media, currentMedia),
    [post, media, currentMedia],
  )

  useEffect(() => {
    const el = captionRef.current
    if (!media.length || !post.text || !el) {
      setCaptionTruncated(false)
      return
    }
    const measure = () => {
      setCaptionTruncated(el.scrollHeight > el.clientHeight + 1)
    }
    const raf = window.requestAnimationFrame(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      window.cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [media.length, post.text])

  const handleCarouselScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    const w = el.clientWidth
    if (w <= 0) return
    const next = Math.max(0, Math.min(media.length - 1, Math.round(el.scrollLeft / w)))
    if (next !== mediaIndex) {
      setMediaIndex(next)
      if (isActive) onZoomChange(1)
    }
  }

  const scrollToMedia = (idx: number) => {
    setMediaIndex(idx)
    if (isActive) onZoomChange(1)
    const el = carouselRef.current
    if (el && el.clientWidth > 0) {
      el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' })
    }
  }

  return (
    <>
      {/* Media Stage — no blocking left/right arrows */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 overflow-hidden py-3">
        {media.length > 1 ? (
          <>
            <div
              ref={carouselRef}
              data-mobile-media-carousel
              onScroll={handleCarouselScroll}
              className={cn(
                'no-scrollbar flex min-h-0 w-full flex-1 snap-x snap-mandatory overflow-y-hidden',
                zoomLocked ? 'overflow-x-hidden' : 'overflow-x-auto',
              )}
            >
              {media.map((m, j) => {
                const activeFrame = isActive && j === safeMediaIndex
                return (
                  <div
                    key={m.id ?? `${m.url}-${j}`}
                    className="flex h-full w-full shrink-0 snap-start snap-always items-center justify-center px-3"
                  >
                    {isVideoMedia(m) ? (
                      <VideoPlayer
                        item={m}
                        poster={post.poster_url}
                        active={activeFrame}
                        autoPlay
                        loop
                        muted={videoMuted}
                        onMutedChange={onMutedChange}
                      />
                    ) : (
                      <ZoomableImage
                        src={m.url}
                        ref={activeFrame ? zoomRef : undefined}
                        onScaleChange={activeFrame ? onZoomChange : NOOP_SCALE}
                      />
                    )}
                  </div>
                )
              })}
            </div>

            <div className="w-full px-3">
              <MediaShelfStrip
                media={media}
                activeIndex={safeMediaIndex}
                onSelect={scrollToMedia}
                posterUrl={post.poster_url}
                motion="minimal"
              />
            </div>
          </>
        ) : media.length === 1 ? (
          <div className="flex min-h-0 w-full flex-1 items-center justify-center px-3">
            {isVideoMedia(media[0]) ? (
              <VideoPlayer
                item={media[0]}
                poster={post.poster_url}
                active={isActive}
                autoPlay
                loop
                muted={videoMuted}
                onMutedChange={onMutedChange}
              />
            ) : (
              <ZoomableImage
                src={media[0].url}
                ref={isActive ? zoomRef : undefined}
                onScaleChange={isActive ? onZoomChange : NOOP_SCALE}
              />
            )}
          </div>
        ) : (
          <div className="mx-4 max-h-full overflow-y-auto overscroll-contain rounded-2xl border border-border bg-[#f7f7f9] p-6 shadow-sm dark:bg-[#161618]">
            <p className="whitespace-pre-wrap break-words text-[16px] leading-[1.75] text-foreground">
              {post.text || '（纯文字灵感）'}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Minimal Museum Placard */}
      <footer
        aria-label="作品信息"
        className="shrink-0 border-t border-border/80 bg-white/88 px-3.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-xl dark:bg-[#0d0d0f]/88"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          {handle ? (
            <button
              type="button"
              onClick={() => {
                onFilterAuthor(handle)
                onClose()
              }}
              title={`查看 @${handle} 全部收藏`}
              className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="size-8 ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
                <AvatarImage src={post.author_avatar ?? undefined} alt="" />
                <AvatarFallback className="bg-secondary text-[11px] font-semibold">
                  {(post.author_name || handle || '?').slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </button>
          ) : (
            <Avatar className="size-8 shrink-0 ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
              <AvatarImage src={post.author_avatar ?? undefined} alt="" />
              <AvatarFallback className="bg-secondary text-[11px] font-semibold">
                {(post.author_name || '?').slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="max-w-[10.5rem] truncate text-[13px] font-semibold text-foreground">
                {post.author_name || handle || '未知作者'}
              </span>
              {post.author_verified ? (
                <BadgeCheck className="-ml-1 size-3.5 shrink-0 text-info" />
              ) : null}
              {handle ? (
                <button
                  type="button"
                  onClick={() => {
                    onFilterAuthor(handle)
                    onClose()
                  }}
                  className="truncate text-[12px] text-muted-foreground transition-colors hover:text-foreground hover:underline"
                  title={`查看 @${handle} 全部收藏`}
                >
                  @{handle}
                </button>
              ) : (
                <span className="text-[12px] text-subtle">归档收藏</span>
              )}
              {topicTags.slice(0, 3).map((t) => {
                const c = tagColor(t)
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      onFilterTag(t)
                      onClose()
                    }}
                    className="inline-flex h-5.5 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-border"
                  >
                    {c ? (
                      <span
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: c }}
                      />
                    ) : null}
                    {t}
                  </button>
                )
              })}
              {topicTags.length > 3 ? (
                <button
                  type="button"
                  onClick={onOpenDetail}
                  className="inline-flex h-5.5 items-center rounded-full bg-secondary px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-border hover:text-foreground"
                >
                  +{topicTags.length - 3}
                </button>
              ) : null}
            </div>

            {media.length > 0 && post.text ? (
              <div className="flex items-baseline gap-2">
                <p
                  ref={captionRef}
                  onClick={captionTruncated ? onOpenDetail : undefined}
                  className={cn(
                    'line-clamp-2 min-w-0 flex-1 break-words text-[13px] leading-[1.55] text-foreground/90',
                    captionTruncated && 'cursor-pointer',
                  )}
                >
                  {post.text}
                </p>
                {captionTruncated ? (
                  <button
                    type="button"
                    onClick={onOpenDetail}
                    className="shrink-0 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    展开全文
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <MetadataRow post={post} parts={metaParts} className="mt-1 pl-[2.625rem]" />
      </footer>
    </>
  )
}

export function PublicMobileFeed({
  posts,
  total,
  index,
  onClose,
  onNavigate,
  onFilterAuthor,
  onFilterTag,
  tagColor,
  hasMore,
  onLoadMore,
}: {
  posts: Post[]
  total?: number
  index: number
  onClose: () => void
  onNavigate: (index: number) => void
  onFilterAuthor: (handle: string) => void
  onFilterTag: (tag: string) => void
  tagColor: (name: string) => string | undefined
  hasMore?: boolean
  onLoadMore?: () => void
}) {
  const toast = useToast()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const activeZoomRef = useRef<ImageZoomHandle>(null)
  const initializedRef = useRef(false)
  const lastReportedRef = useRef(index)
  const preloadedRef = useRef<Set<string>>(new Set())

  const [activeIndex, setActiveIndex] = useState(index)
  const [videoMuted, setVideoMuted] = useState(true)
  const [zoomScale, setZoomScale] = useState(1)
  const [detailOpen, setDetailOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [hasSwiped, setHasSwiped] = useState(false)

  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, posts.length - 1))
  const activePost = posts[safeIndex]
  const activeMedia = useMemo(() => (activePost ? sortMedia(activePost) : []), [activePost])
  const activeHandle = activePost?.author_handle?.replace(/^@/, '') || null
  const activeTopicTags = useMemo(
    () => (activePost?.tags ?? []).filter((t) => !SYSTEM_TAGS.has(t)),
    [activePost?.tags],
  )
  const activeMetaParts = useMemo(
    () => (activePost ? getMetaParts(activePost, activeMedia, activeMedia[0] ?? null) : []),
    [activePost, activeMedia],
  )
  const ambientUrl =
    activeMedia[0] && !isVideoMedia(activeMedia[0])
      ? activeMedia[0].url
      : activePost?.poster_url || null

  const zoomLocked = zoomScale > 1.05
  const scrollLocked = zoomLocked || detailOpen

  // Initial snap positioning without flashing slide 0.
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    let raf1 = 0
    let raf2 = 0
    const position = () => {
      const h = el.clientHeight
      if (h > 0) {
        el.scrollTop = index * h
        raf2 = window.requestAnimationFrame(() => {
          initializedRef.current = true
        })
      } else {
        raf1 = window.requestAnimationFrame(position)
      }
    }
    position()
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
    // Mount-only initial snap position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-pagination as user approaches the end of the loaded list.
  useEffect(() => {
    if (hasMore && onLoadMore && safeIndex >= posts.length - 3) {
      onLoadMore()
    }
  }, [safeIndex, posts.length, hasMore, onLoadMore])

  // Preload nearby slides silently so rapid vertical flicking feels instant.
  useEffect(() => {
    const start = Math.max(0, safeIndex - 2)
    const end = Math.min(posts.length - 1, safeIndex + 2)
    for (let i = start; i <= end; i++) {
      const p = posts[i]
      if (!p) continue
      const items = sortMedia(p)
      const first = items[0]
      const url = first && !isVideoMedia(first) ? first.url : p.poster_url
      if (!url || preloadedRef.current.has(url)) continue
      preloadedRef.current.add(url)
      const img = new Image()
      img.src = url
    }
  }, [posts, safeIndex])

  // Keyboard support (also handy on narrow desktop windows).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'Escape') {
        if (detailOpen) setDetailOpen(false)
        else onClose()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (scrollLocked) return
        const el = scrollerRef.current
        if (!el || el.clientHeight <= 0) return
        e.preventDefault()
        const delta = e.key === 'ArrowDown' ? 1 : -1
        const targetIdx = Math.max(0, Math.min(posts.length - 1, safeIndex + delta))
        el.scrollTo({ top: targetIdx * el.clientHeight, behavior: 'smooth' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detailOpen, scrollLocked, safeIndex, posts.length, onClose])

  const handleFeedScroll = useCallback(
    (e: UIEvent<HTMLDivElement>) => {
      if (!initializedRef.current) return
      const el = e.currentTarget
      const h = el.clientHeight
      if (h <= 0) return
      const next = Math.max(0, Math.min(posts.length - 1, Math.round(el.scrollTop / h)))
      if (next !== lastReportedRef.current) {
        lastReportedRef.current = next
        setActiveIndex(next)
        setHasSwiped(true)
        setZoomScale(1)
        setDetailOpen(false)
        onNavigate(next)
      }
    },
    [posts.length, onNavigate],
  )

  const handleCopy = async () => {
    if (!activePost) return
    const ok = await copyUrl(activePost.url)
    if (ok) {
      setCopied(true)
      toast.success('已复制原推文链接', { id: 'copy-link' })
      window.setTimeout(() => setCopied(false), 1600)
    } else {
      toast.error('复制失败，请手动打开链接', { id: 'copy-link' })
    }
  }

  if (!activePost) return null

  return (
    <div className="relative flex size-full min-h-0 flex-col overflow-hidden">
      {/* Subtle ambient color tint behind artwork */}
      {ambientUrl ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <img
            src={ambientUrl}
            alt=""
            className="size-full scale-125 object-cover opacity-[0.045] blur-3xl transition-opacity duration-500 dark:opacity-[0.14]"
          />
        </div>
      ) : null}

      {/* Fixed Top Toolbar */}
      <div
        className="relative z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-white/85 px-3 backdrop-blur-xl dark:bg-[#0d0d0f]/85"
        role="toolbar"
        aria-label="预览工具栏"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-[12px] font-medium tabular-nums text-muted-foreground">
            {safeIndex + 1} / {Math.max(total ?? 0, posts.length)}
          </span>
          {zoomLocked ? (
            <button
              type="button"
              onClick={() => {
                activeZoomRef.current?.reset()
                setZoomScale(1)
              }}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-border"
            >
              <RotateCcw className="size-3" />
              复位
            </button>
          ) : safeIndex === 0 && posts.length > 1 && !hasSwiped ? (
            <span className="truncate text-[11px] text-subtle">· 上滑切换</span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeMedia.length > 0 ? (
            <Button
              className="h-8 gap-1.5 rounded-full bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:opacity-90"
              onClick={() => triggerPublicDownload(activePost.id)}
            >
              <Download className="size-3.5" />
              {activeMedia.length > 1 ? `下载 ${activeMedia.length} 项` : '下载'}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            className="h-8 w-8 rounded-full bg-secondary/90 text-foreground hover:bg-border"
            aria-label="在 X 查看原推文"
            title="在 X 查看原推文"
            onClick={() => window.open(activePost.url, '_blank', 'noreferrer')}
          >
            <ExternalLink className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => void handleCopy()}
            aria-label="复制链接"
            title="复制原推文链接"
          >
            {copied ? (
              <Check className="size-4 text-[#16a34a] dark:text-[#4ade80]" />
            ) : (
              <Link2 className="size-4" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="关闭"
            title="关闭 (Esc)"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      {/* Douyin-style Vertical Snap Feed Scroller */}
      <div
        ref={scrollerRef}
        data-mobile-feed-scroller
        onScroll={handleFeedScroll}
        className={cn(
          'no-scrollbar relative z-10 min-h-0 flex-1 snap-y snap-mandatory overscroll-y-contain',
          scrollLocked ? 'overflow-y-hidden' : 'overflow-y-auto',
        )}
      >
        {posts.map((post, i) => {
          const shouldRender = Math.abs(i - safeIndex) <= 1
          return (
            <section
              key={post.id}
              data-feed-slide={i}
              className="relative flex h-full w-full shrink-0 snap-start snap-always flex-col overflow-hidden"
            >
              {shouldRender ? (
                <MobileFeedSlide
                  post={post}
                  isActive={i === safeIndex}
                  zoomLocked={zoomLocked && i === safeIndex}
                  videoMuted={videoMuted}
                  onMutedChange={setVideoMuted}
                  zoomRef={activeZoomRef}
                  onZoomChange={setZoomScale}
                  onOpenDetail={() => setDetailOpen(true)}
                  onFilterAuthor={onFilterAuthor}
                  onFilterTag={onFilterTag}
                  onClose={onClose}
                  tagColor={tagColor}
                />
              ) : null}
            </section>
          )
        })}
      </div>

      {/* Shared On-Demand Expanded Detail Sheet */}
      <AnimatePresence>
        {detailOpen ? (
          <>
            <motion.div
              key="mobile-detail-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 z-30 bg-black/20 backdrop-blur-[1px] dark:bg-black/45"
              onClick={() => setDetailOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              key="mobile-detail-sheet"
              role="region"
              aria-label="作品详情内容"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.16 }}
              className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 max-h-[min(65%,32rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card/96 p-5 shadow-[0_20px_56px_-16px_rgba(0,0,0,0.18)] backdrop-blur-xl dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.75)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar className="size-9 shrink-0 ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
                    <AvatarImage src={activePost.author_avatar ?? undefined} alt="" />
                    <AvatarFallback className="bg-secondary text-xs font-semibold">
                      {(activePost.author_name || activeHandle || '?').slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {activePost.author_name || activeHandle || '未知作者'}
                      </span>
                      {activePost.author_verified ? (
                        <BadgeCheck className="size-4 shrink-0 text-info" />
                      ) : null}
                    </div>
                    {activeHandle ? (
                      <button
                        type="button"
                        onClick={() => {
                          onFilterAuthor(activeHandle)
                          onClose()
                        }}
                        className="truncate text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline"
                        title={`查看 @${activeHandle} 全部收藏`}
                      >
                        @{activeHandle} · 查看全部
                      </button>
                    ) : (
                      <span className="text-xs text-subtle">归档收藏</span>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="收起详情"
                  title="收起详情 (Esc)"
                  onClick={() => setDetailOpen(false)}
                >
                  <X className="size-4" />
                </Button>
              </div>

              <div className="mt-4 space-y-4">
                {activePost.text ? (
                  <p className="select-text whitespace-pre-wrap break-words text-[14.5px] leading-[1.75] text-foreground">
                    {activePost.text}
                  </p>
                ) : null}

                {activeTopicTags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeTopicTags.map((t) => {
                      const c = tagColor(t)
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            onFilterTag(t)
                            onClose()
                          }}
                          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-secondary px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-border"
                        >
                          {c ? (
                            <span
                              className="size-1.5 rounded-full"
                              style={{ backgroundColor: c }}
                            />
                          ) : null}
                          {t}
                        </button>
                      )
                    })}
                  </div>
                ) : null}

                <MetadataRow
                  post={activePost}
                  parts={activeMetaParts}
                  className="border-t border-border/70 pt-3"
                />
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
