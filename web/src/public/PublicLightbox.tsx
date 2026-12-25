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
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'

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
  index,
  open,
  onClose,
  onNavigate,
  onFilterAuthor,
  onFilterTag,
  tagColor,
}: {
  posts: Post[]
  index: number
  open: boolean
  onClose: () => void
  onNavigate: (index: number) => void
  onFilterAuthor: (handle: string) => void
  onFilterTag: (tag: string) => void
  tagColor: (name: string) => string | undefined
}) {
  const toast = useToast()
  const post = index >= 0 && index < posts.length ? posts[index] : null
  const [mediaIndex, setMediaIndex] = useState(0)
  const [collapsed, setCollapsed] = useState(false)
  const [direction, setDirection] = useState(0)
  const [zoomScale, setZoomScale] = useState(1)
  const [copied, setCopied] = useState(false)
  const zoomRef = useRef<ImageZoomHandle>(null)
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
  }, [post?.id])

  useEffect(() => {
    if (open) setCollapsed(false)
  }, [open])

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prevOverflow
    }
  }, [open])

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
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
        return
      }
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') prevPost()
      else if (e.key === 'ArrowRight') nextPost()
      else if (e.key === '[' && media.length > 1) {
        setMediaIndex((i) => (i - 1 + media.length) % media.length)
      } else if (e.key === ']' && media.length > 1) {
        setMediaIndex((i) => (i + 1) % media.length)
      } else if (e.key.toLowerCase() === 'i') {
        setCollapsed((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, prevPost, nextPost, media.length])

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

            <div className="flex items-center gap-1">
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
                onClick={() => setCollapsed((v) => !v)}
                aria-label={collapsed ? '展开信息' : '收起信息'}
                title={collapsed ? '展开信息 (I)' : '收起信息 (I)'}
              >
                {collapsed ? <PanelRightOpen className="size-4" /> : <PanelRightClose className="size-4" />}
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

          {/* Viewing Room Body */}
          <div className="relative z-10 flex min-h-0 flex-1 flex-col md:flex-row">
            {/* Artwork Stage */}
            <div
              className={cn(
                'relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-4 py-4 sm:px-8 sm:py-6',
                !collapsed && 'max-h-[46svh] md:max-h-none md:pr-[24.5rem]',
              )}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onWheel={handleWheel}
            >
              <motion.div
                key={`${post.id}-${currentMedia?.url ?? 'text'}`}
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
                  <div className="w-full max-w-lg rounded-2xl border border-border bg-[#f7f7f9] p-7 shadow-sm dark:bg-[#161618] sm:p-10">
                    <p className="whitespace-pre-wrap break-words text-[16px] leading-[1.75] text-foreground sm:text-[18px]">
                      {post.text || '（纯文字灵感）'}
                    </p>
                  </div>
                )}
              </motion.div>

              {/* Clean Thumbnail Strip underneath artwork */}
              {media.length > 1 ? (
                <div
                  className="no-scrollbar flex max-w-full shrink-0 items-center justify-center gap-2 overflow-x-auto rounded-xl border border-border bg-white/88 px-2.5 py-2 shadow-sm backdrop-blur-md dark:bg-[#161618]/88"
                  aria-label="多帧缩略图"
                >
                  {media.map((m, i) => (
                    <button
                      type="button"
                      key={m.id ?? `${m.url}-${i}`}
                      onClick={() => setMediaIndex(i)}
                      aria-label={`查看第 ${i + 1} 帧`}
                      className={cn(
                        'size-10 shrink-0 overflow-hidden rounded-lg transition-all',
                        i === mediaIndex
                          ? 'ring-2 ring-foreground ring-offset-1 ring-offset-card opacity-100'
                          : 'opacity-50 hover:opacity-90',
                      )}
                    >
                      {isVideoMedia(m) ? (
                        <span className="flex size-full items-center justify-center bg-neutral-800">
                          <Play className="size-3.5 text-white" />
                        </span>
                      ) : (
                        <img src={m.url} alt="" className="size-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Circular Previous / Next */}
              <button
                type="button"
                onClick={prevPost}
                disabled={index <= 0}
                aria-label="上一件作品"
                title="上一件 (←)"
                className="absolute left-3 top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/92 text-foreground shadow-sm backdrop-blur-md transition hover:bg-white disabled:pointer-events-none disabled:opacity-40 dark:bg-[#1c1c20]/90 dark:hover:bg-[#26262b] sm:left-5"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                type="button"
                onClick={nextPost}
                disabled={index >= posts.length - 1}
                aria-label="下一件作品"
                title="下一件 (→)"
                className={cn(
                  'absolute right-3 top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/92 text-foreground shadow-sm backdrop-blur-md transition-[right,background-color,opacity] hover:bg-white disabled:pointer-events-none disabled:opacity-40 dark:bg-[#1c1c20]/90 dark:hover:bg-[#26262b] sm:right-5',
                  !collapsed && 'md:right-[25rem]',
                )}
              >
                <ChevronRight className="size-5" />
              </button>
            </div>

            {/* Floating White Info Card */}
            <AnimatePresence>
              {!collapsed ? (
                <motion.aside
                  key="public-info-card"
                  className="flex min-h-0 flex-1 w-full shrink-0 flex-col overflow-y-auto border-t border-border bg-card md:absolute md:inset-y-4 md:right-4 md:z-30 md:w-[22.5rem] md:flex-none md:rounded-2xl md:border md:shadow-[0_16px_48px_-16px_rgba(0,0,0,0.12)] dark:md:shadow-[0_20px_56px_-16px_rgba(0,0,0,0.7)]"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={{ duration: 0.2 }}
                >
                  {/* Creator Header */}
                  <div className="p-5 pb-4">
                    <div className="flex items-start gap-3">
                      <Avatar className="size-10 ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
                        <AvatarImage src={post.author_avatar ?? undefined} alt="" />
                        <AvatarFallback className="bg-secondary text-xs font-semibold">
                          {(post.author_name || handle || '?').slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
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
                  </div>

                  {/* Text + Topic Pills + Clean 2x2 Info Grid */}
                  <div className="flex-1 space-y-5 px-5 pb-5">
                    {post.text ? (
                      <p className="whitespace-pre-wrap break-words text-[14.5px] leading-[1.7] text-foreground">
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

                    {/* 2x2 Info Grid */}
                    <dl className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-[#f7f7f9] p-3 dark:bg-secondary/70">
                        <dt className="text-[11px] text-subtle">尺寸规格</dt>
                        <dd className="mt-1 text-[12.5px] font-medium tabular-nums text-foreground">
                          {specText}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-[#f7f7f9] p-3 dark:bg-secondary/70">
                        <dt className="text-[11px] text-subtle">大小与时长</dt>
                        <dd className="mt-1 text-[12.5px] font-medium tabular-nums text-foreground">
                          {sizeDurationText}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-[#f7f7f9] p-3 dark:bg-secondary/70">
                        <dt className="text-[11px] text-subtle">发布日期</dt>
                        <dd className="mt-1 text-[12.5px] font-medium tabular-nums text-foreground">
                          {post.created_at ? formatDate(post.created_at) : '—'}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-[#f7f7f9] p-3 dark:bg-secondary/70">
                        <dt className="text-[11px] text-subtle">互动数据</dt>
                        <dd className="mt-1 flex items-center gap-2.5 text-[12.5px] font-medium tabular-nums text-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Heart className="size-3 text-subtle" />
                            {formatCount(post.favorite_count ?? 0)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageCircle className="size-3 text-subtle" />
                            {formatCount(post.reply_count ?? 0)}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Action Dock */}
                  <div className="sticky bottom-0 space-y-2 border-t border-border/80 bg-card/95 p-4 backdrop-blur-md">
                    <Button
                      className="h-10 w-full gap-2 rounded-full bg-primary text-[13px] font-medium text-primary-foreground hover:opacity-90"
                      onClick={() => triggerPublicDownload(post.id)}
                    >
                      <Download className="size-4" />
                      {media.length > 1
                        ? `打包下载全部 ${media.length} 项`
                        : '下载原素材'}
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-9.5 w-full gap-2 rounded-full bg-secondary text-[13px] font-medium text-foreground hover:bg-border"
                      onClick={() => window.open(post.url, '_blank', 'noreferrer')}
                    >
                      <ExternalLink className="size-3.5" />
                      在 X 查看原推文
                    </Button>
                  </div>
                </motion.aside>
              ) : null}
            </AnimatePresence>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
