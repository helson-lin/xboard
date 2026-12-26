import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { TouchEvent, WheelEvent } from 'react'
import {
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Heart,
  Link2,
  MessageCircle,
  Minus,
  Plus,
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
import { useScrollLock } from '@/lib/useScrollLock'
import { cn } from '@/lib/utils'
import { SYSTEM_TAGS } from './PublicGalleryCard'
import { PublicMobileFeed } from './PublicMobileFeed'

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    setIsMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return isMobile
}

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

export function PublicLightbox({
  posts,
  total,
  index,
  open,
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
  open: boolean
  onClose: () => void
  onNavigate: (index: number) => void
  onFilterAuthor: (handle: string) => void
  onFilterTag: (tag: string) => void
  tagColor: (name: string) => string | undefined
  hasMore?: boolean
  onLoadMore?: () => void
}) {
  const toast = useToast()
  const isMobile = useIsMobile()
  const post = index >= 0 && index < posts.length ? posts[index] : null
  const [mediaIndex, setMediaIndex] = useState(0)
  const [detailOpen, setDetailOpen] = useState(false)
  const [direction, setDirection] = useState(0)
  const [zoomScale, setZoomScale] = useState(1)
  const [copied, setCopied] = useState(false)
  const [captionTruncated, setCaptionTruncated] = useState(false)
  const zoomRef = useRef<ImageZoomHandle>(null)
  const captionRef = useRef<HTMLParagraphElement>(null)
  const touchRef = useRef<{ x: number; y: number; onMedia: boolean } | null>(null)
  const lastWheelNav = useRef(0)

  const media = useMemo(() => (post ? sortMedia(post) : []), [post])
  const currentMedia = media.length
    ? media[Math.min(mediaIndex, media.length - 1)]
    : null
  const currentIsImage = Boolean(currentMedia && !isVideoMedia(currentMedia))
  const ambientUrl =
    currentMedia && !isVideoMedia(currentMedia)
      ? currentMedia.url
      : post?.poster_url || null

  const topicTags = useMemo(
    () => (post?.tags ?? []).filter((t) => !SYSTEM_TAGS.has(t)),
    [post?.tags],
  )

  useEffect(() => {
    setMediaIndex(0)
    setZoomScale(1)
    setDetailOpen(false)
  }, [post?.id])

  useEffect(() => {
    setZoomScale(1)
  }, [mediaIndex])

  useEffect(() => {
    setDetailOpen(false)
  }, [open])

  useEffect(() => {
    const el = captionRef.current
    if (!open || !currentMedia || !post?.text || !el) {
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
  }, [open, post?.id, post?.text, currentMedia])

  useScrollLock(open)

  const prevPost = useCallback(() => {
    if (index > 0) {
      setDirection(-1)
      onNavigate(index - 1)
    }
  }, [index, onNavigate])

  const nextPost = useCallback(() => {
    if (index >= 0 && index < posts.length - 1) {
      setDirection(1)
      onNavigate(index + 1)
    }
  }, [index, posts.length, onNavigate])

  useEffect(() => {
    if (!open || isMobile) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
        return
      }
      if (e.key === 'Escape') {
        if (detailOpen) setDetailOpen(false)
        else onClose()
      } else if (e.key === 'ArrowLeft') prevPost()
      else if (e.key === 'ArrowRight') nextPost()
      else if (e.key === '[' && media.length > 1) {
        setMediaIndex((i) => (i - 1 + media.length) % media.length)
      } else if (e.key === ']' && media.length > 1) {
        setMediaIndex((i) => (i + 1) % media.length)
      } else if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key >= '1' &&
        e.key <= '9' &&
        media.length > 1
      ) {
        const idx = Number(e.key) - 1
        if (idx < media.length) setMediaIndex(idx)
      } else if (e.key.toLowerCase() === 'i') {
        setDetailOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, isMobile, detailOpen, onClose, prevPost, nextPost, media.length])

  const handleCopy = async () => {
    if (!post) return
    const ok = await copyUrl(post.url)
    if (ok) {
      setCopied(true)
      toast.success('已复制原推文链接', { id: 'copy-link' })
      window.setTimeout(() => setCopied(false), 1600)
    } else {
      toast.error('复制失败，请手动打开链接', { id: 'copy-link' })
    }
  }

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0]
    if (!t) return
    const el = e.target as HTMLElement | null
    touchRef.current = {
      x: t.clientX,
      y: t.clientY,
      onMedia: Boolean(el?.closest('video, [data-zoomable-image]')),
    }
  }

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchRef.current
    touchRef.current = null
    if (!start || start.onMedia) return
    const t = e.changedTouches[0]
    if (!t) return
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.25) return
    if (dx > 0) prevPost()
    else nextPost()
  }

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY) || Math.abs(e.deltaX) < 40) return
    const now = Date.now()
    if (now - lastWheelNav.current < 400) return
    lastWheelNav.current = now
    if (e.deltaX > 0) nextPost()
    else prevPost()
  }

  const handle = post?.author_handle?.replace(/^@/, '') || null
  const specText = (() => {
    if (!post) return '—'
    if (currentMedia?.width && currentMedia?.height) {
      return `${currentMedia.width} × ${currentMedia.height}`
    }
    if (post.width && post.height) {
      return `${post.width} × ${post.height}`
    }
    if (media.length > 1) return `${media.length} 项媒体`
    return post.media_kind === 'video' ? '视频' : post.media_kind === 'image' ? '原图' : '纯文字'
  })()

  const sizeDurationText = (() => {
    if (!post) return '—'
    const parts: string[] = []
    const sz = post.total_size ?? post.size_bytes ?? 0
    if (sz > 0) parts.push(formatSize(sz))
    if (post.duration) parts.push(formatDuration(post.duration))
    return parts.join(' · ') || '—'
  })()

  const metaParts = [
    specText !== '—' ? specText : null,
    sizeDurationText !== '—' ? sizeDurationText : null,
    post?.created_at ? formatDate(post.created_at) : null,
  ].filter((v): v is string => Boolean(v))

  const renderMetadata = (className?: string) => (
    <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] tabular-nums text-subtle', className)}>
      {metaParts.map((part, i) => (
        <span key={`${part}-${i}`} className="inline-flex items-center gap-2">
          {i > 0 ? <span aria-hidden="true" className="opacity-40">·</span> : null}
          <span>{part}</span>
        </span>
      ))}
      {metaParts.length > 0 ? <span aria-hidden="true" className="opacity-40">·</span> : null}
      <span className="inline-flex items-center gap-2.5">
        <span className="inline-flex items-center gap-1">
          <Heart className="size-3" />
          {formatCount(post?.favorite_count ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageCircle className="size-3" />
          {formatCount(post?.reply_count ?? 0)}
        </span>
      </span>
    </div>
  )

  return (
    <AnimatePresence>
      {open && post ? (
        <motion.div
          key="public-lightbox"
          data-lightbox-open="true"
          className="public-gallery agndex-dashboard fixed inset-0 z-[60] flex flex-col overflow-hidden bg-white/96 text-foreground backdrop-blur-2xl dark:bg-[#0d0d0f]/96"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-label="作品详情"
        >
          {isMobile ? (
            <PublicMobileFeed
              posts={posts}
              total={total}
              index={index}
              onClose={onClose}
              onNavigate={onNavigate}
              onFilterAuthor={onFilterAuthor}
              onFilterTag={onFilterTag}
              tagColor={tagColor}
              hasMore={hasMore}
              onLoadMore={onLoadMore}
            />
          ) : (
            <>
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

          {/* Clean Top Bar */}
          <div
            className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-white/80 px-3 backdrop-blur-xl dark:bg-[#0d0d0f]/80 sm:px-5"
            role="toolbar"
            aria-label="预览工具栏"
          >
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="text-[12px] font-medium tabular-nums text-muted-foreground">
                {index + 1} / {posts.length}
              </span>

              {currentIsImage ? (
                <div className="hidden items-center gap-0.5 sm:flex">
                  <span className="mr-2 h-4 w-px bg-border" aria-hidden="true" />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="缩小图片"
                    title="缩小图片"
                    disabled={zoomScale <= 1}
                    onClick={() => zoomRef.current?.zoomOut()}
                  >
                    <Minus className="size-3.5" />
                  </Button>
                  <span className="min-w-11 text-center text-[12px] tabular-nums text-muted-foreground">
                    {Math.round(zoomScale * 100)}%
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="放大图片"
                    title="放大图片"
                    disabled={zoomScale >= 8}
                    onClick={() => zoomRef.current?.zoomIn()}
                  >
                    <Plus className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="复位图片"
                    title="复位图片"
                    onClick={() => zoomRef.current?.reset()}
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {media.length > 0 ? (
                <Button
                  className="h-8 gap-1.5 rounded-full bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:opacity-90 sm:px-3.5 sm:text-[12.5px]"
                  onClick={() => triggerPublicDownload(post.id)}
                >
                  <Download className="size-3.5" />
                  <span className="sm:hidden">
                    {media.length > 1 ? `下载 ${media.length} 项` : '下载'}
                  </span>
                  <span className="hidden sm:inline">
                    {media.length > 1 ? `下载全部 ${media.length} 项` : '下载原素材'}
                  </span>
                </Button>
              ) : null}
              <Button
                variant="ghost"
                className="h-8 gap-1.5 rounded-full bg-secondary/90 px-2.5 text-[12.5px] font-medium text-foreground hover:bg-border sm:px-3"
                aria-label="在 X 查看原推文"
                title="在 X 查看原推文"
                onClick={() => window.open(post.url, '_blank', 'noreferrer')}
              >
                <ExternalLink className="size-3.5" />
                <span className="hidden sm:inline">原推文</span>
              </Button>
              <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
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

          {/* Full-Width Artwork Stage */}
          <div
            className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-3 py-3 sm:px-20 sm:py-5"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onWheel={handleWheel}
          >
            <motion.div
              key={post.id}
              initial={{ opacity: 0, x: direction * 36 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-h-0 w-full flex-1 items-center justify-center"
            >
              {currentMedia ? (
                isVideoMedia(currentMedia) ? (
                  <VideoPlayer item={currentMedia} poster={post.poster_url} />
                ) : (
                  <ZoomableImage
                    key={currentMedia.url}
                    src={currentMedia.url}
                    ref={zoomRef}
                    onScaleChange={setZoomScale}
                  />
                )
              ) : (
                <div className="w-full max-w-xl rounded-2xl border border-border bg-[#f7f7f9] p-7 shadow-sm dark:bg-[#161618] sm:p-10">
                  <p className="whitespace-pre-wrap break-words text-[16px] leading-[1.75] text-foreground sm:text-[18px]">
                    {post.text || '（纯文字灵感）'}
                  </p>
                </div>
              )}
            </motion.div>

            {/* Bookshelf spine switcher underneath artwork */}
            {media.length > 1 ? (
              <MediaShelfStrip
                media={media}
                activeIndex={Math.min(mediaIndex, media.length - 1)}
                onSelect={setMediaIndex}
                posterUrl={post.poster_url}
                motion="subtle"
              />
            ) : null}

            {/* Symmetrical Circular Previous / Next */}
            <button
              type="button"
              onClick={prevPost}
              disabled={index <= 0}
              aria-label="上一件作品"
              title="上一件 (←)"
              className="absolute left-2.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/92 text-foreground shadow-sm backdrop-blur-md transition hover:bg-white disabled:pointer-events-none disabled:opacity-40 dark:bg-[#1c1c20]/90 dark:hover:bg-[#26262b] sm:left-5 sm:size-10"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              onClick={nextPost}
              disabled={index >= posts.length - 1}
              aria-label="下一件作品"
              title="下一件 (→)"
              className="absolute right-2.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/92 text-foreground shadow-sm backdrop-blur-md transition hover:bg-white disabled:pointer-events-none disabled:opacity-40 dark:bg-[#1c1c20]/90 dark:hover:bg-[#26262b] sm:right-5 sm:size-10"
            >
              <ChevronRight className="size-5" />
            </button>

            {/* On-demand Expanded Detail Sheet */}
            <AnimatePresence>
              {detailOpen ? (
                <>
                  <motion.div
                    key="public-detail-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="absolute inset-0 z-30 bg-black/20 backdrop-blur-[1px] dark:bg-black/45"
                    onClick={() => setDetailOpen(false)}
                    aria-hidden="true"
                  />
                  <motion.div
                    key="public-detail-sheet"
                    role="region"
                    aria-label="作品详情内容"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 12 }}
                    transition={{ duration: 0.16 }}
                    className="absolute inset-x-3 bottom-3 z-40 mx-auto max-h-[min(65%,32rem)] w-[min(calc(100%-1.5rem),40rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card/96 p-5 shadow-[0_20px_56px_-16px_rgba(0,0,0,0.18)] backdrop-blur-xl dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.75)] sm:bottom-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="size-9 shrink-0 ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
                          <AvatarImage src={post.author_avatar ?? undefined} alt="" />
                          <AvatarFallback className="bg-secondary text-xs font-semibold">
                            {(post.author_name || handle || '?').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {post.author_name || handle || '未知作者'}
                            </span>
                            {post.author_verified ? (
                              <BadgeCheck className="size-4 shrink-0 text-info" />
                            ) : null}
                          </div>
                          {handle ? (
                            <button
                              type="button"
                              onClick={() => {
                                onFilterAuthor(handle)
                                onClose()
                              }}
                              className="truncate text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline"
                              title={`查看 @${handle} 全部收藏`}
                            >
                              @{handle} · 查看全部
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
                      {post.text ? (
                        <p className="select-text whitespace-pre-wrap break-words text-[14.5px] leading-[1.75] text-foreground">
                          {post.text}
                        </p>
                      ) : null}

                      {topicTags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {topicTags.map((t) => {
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

                      {renderMetadata('border-t border-border/70 pt-3')}
                    </div>
                  </motion.div>
                </>
              ) : null}
            </AnimatePresence>
          </div>

          {/* Minimal Bottom Museum Placard */}
          <footer
            aria-label="作品信息"
            className="relative z-20 shrink-0 border-t border-border/80 bg-white/85 px-3.5 py-2.5 backdrop-blur-xl dark:bg-[#0d0d0f]/85 sm:px-6 sm:py-3"
          >
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 md:flex-row md:items-center md:justify-between md:gap-6">
              <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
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
                    <span className="max-w-[12rem] truncate text-[13px] font-semibold text-foreground">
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
                    {topicTags.slice(0, 4).map((t) => {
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
                    {topicTags.length > 4 ? (
                      <button
                        type="button"
                        onClick={() => setDetailOpen(true)}
                        className="inline-flex h-5.5 items-center rounded-full bg-secondary px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-border hover:text-foreground"
                        title="查看全部标签与正文 (I)"
                      >
                        +{topicTags.length - 4}
                      </button>
                    ) : null}
                  </div>

                  {currentMedia && post.text ? (
                    <div className="flex items-baseline gap-2">
                      <p
                        ref={captionRef}
                        onClick={captionTruncated ? () => setDetailOpen((v) => !v) : undefined}
                        className={cn(
                          'line-clamp-2 min-w-0 flex-1 break-words text-[13px] leading-[1.55] text-foreground/90 sm:text-[13.5px]',
                          captionTruncated && 'cursor-pointer hover:text-foreground',
                        )}
                      >
                        {post.text}
                      </p>
                      {captionTruncated ? (
                        <button
                          type="button"
                          onClick={() => setDetailOpen((v) => !v)}
                          className="shrink-0 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                          {detailOpen ? '收起' : '展开全文'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {renderMetadata('shrink-0 pl-[2.625rem] md:justify-end md:pl-0')}
            </div>
          </footer>
            </>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
