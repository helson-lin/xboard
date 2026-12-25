import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject, TouchEvent, WheelEvent } from 'react'
import {
  AlertTriangle,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Heart,
  MessageCircle,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { VideoPlayer } from '@/components/board/VideoPlayer'
import { ZoomableImage, type ImageZoomHandle } from '@/components/board/ZoomableImage'
import { PostTagEditor } from '@/components/board/PostTagEditor'
import type { MediaItem, Post, Tag } from '@/lib/types'
import {
  formatCount,
  formatDate,
  formatDuration,
  formatSize,
  hexToRgba,
  humanizeError,
  isVideoMedia,
  tagInk,
} from '@/lib/format'
import { cn } from '@/lib/utils'
import { triggerDownload, triggerPublicDownload } from '@/lib/api'

function sortMedia(post: Post): MediaItem[] {
  return post.media?.length
    ? [...post.media].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    : [...(post.videos ?? []), ...(post.images ?? [])]
}

function MediaView({
  item,
  poster,
  zoomRef,
  onScaleChange,
}: {
  item: MediaItem
  poster?: string | null
  zoomRef: RefObject<ImageZoomHandle | null>
  onScaleChange: (scale: number) => void
}) {
  if (isVideoMedia(item)) {
    return <VideoPlayer item={item} poster={poster} />
  }
  return (
    <ZoomableImage
      key={item.url}
      src={item.url}
      ref={zoomRef}
      onScaleChange={onScaleChange}
    />
  )
}

export function PostLightbox({
  posts,
  index,
  open,
  onClose,
  onNavigate,
  onDelete,
  onRetag,
  onRetryPost,
  onSaveNote,
  onSaveTags,
  tags = [],
  tagColor,
  busy,
  readOnly,
}: {
  posts: Post[]
  index: number
  open: boolean
  onClose: () => void
  onNavigate: (index: number) => void
  onDelete?: (post: Post) => void
  onRetag?: (post: Post) => void
  onRetryPost?: (post: Post) => void
  onSaveNote?: (post: Post, note: string) => void
  onSaveTags?: (post: Post, tags: string[]) => Promise<void>
  tags?: Tag[]
  tagColor: (name: string) => string | undefined
  busy: boolean
  readOnly?: boolean
}) {
  const post = index >= 0 && index < posts.length ? posts[index] : null
  const [note, setNote] = useState('')
  const [mediaIndex, setMediaIndex] = useState(0)
  const [collapsed, setCollapsed] = useState(false)
  const zoomRef = useRef<ImageZoomHandle>(null)
  const [zoomScale, setZoomScale] = useState(1)
  const touchRef = useRef<{ x: number; y: number; onMedia: boolean } | null>(null)
  const lastWheelNav = useRef(0)

  const media = useMemo(() => (post ? sortMedia(post) : []), [post])
  const errInfo = useMemo(
    () => (post?.error ? humanizeError(post.error) : null),
    [post?.error],
  )

  useEffect(() => {
    setNote(post?.note ?? '')
    setMediaIndex(0)
    setZoomScale(1)
  }, [post?.id, post?.note])

  useEffect(() => {
    if (open) setCollapsed(false)
  }, [open])

  // Lock background page scroll while the lightbox is open.
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prevOverflow
    }
  }, [open])

  const prev = useCallback(() => {
    if (index > 0) onNavigate(index - 1)
  }, [index, onNavigate])

  const next = useCallback(() => {
    if (index >= 0 && index < posts.length - 1) onNavigate(index + 1)
  }, [index, posts.length, onNavigate])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const editing = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]'),
      )
      if (e.key === 'Escape') {
        if (editing && target) {
          target.blur()
          return
        }
        onClose()
        return
      }
      if (editing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft') prev()
      else if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, prev, next, onClose])

  if (!open || !post) return null

  const dirty = note !== (post.note ?? '')
  const currentMedia = media.length
    ? media[Math.min(mediaIndex, media.length - 1)]
    : null
  const currentIsImage = Boolean(currentMedia && !isVideoMedia(currentMedia))

  const mediaKindLabel =
    post.media_kind === 'video'
      ? '视频'
      : post.media_kind === 'image'
        ? '图片'
        : '文字'
  const hasKindTag = Boolean(
    post.tags?.some(
      (t) =>
        t === mediaKindLabel ||
        (post.media_kind === 'video' && (t === '短视频' || t === '长视频')) ||
        (post.media_kind === 'text' && t === '纯文字'),
    ),
  )

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0]
    if (!t) return
    const el = e.target as HTMLElement | null
    touchRef.current = {
      x: t.clientX,
      y: t.clientY,
      onMedia: !!el?.closest('video, [data-zoomable-image]'),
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
    if (Math.abs(dx) < 64) return
    if (Math.abs(dx) < Math.abs(dy) * 1.25) return
    if (dx > 0) prev()
    else next()
  }

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) return
    if (Math.abs(e.deltaX) < 40) return
    const now = Date.now()
    if (now - lastWheelNav.current < 400) return
    lastWheelNav.current = now
    if (e.deltaX > 0) next()
    else prev()
  }

  return (
    <div
      data-lightbox-open="true"
      className="fixed inset-0 z-[60] flex flex-col bg-background text-foreground"
      role="dialog"
      aria-modal="true"
      aria-label="推文详情"
    >
      {/* Toolbar */}
      <div
        className="flex h-14 shrink-0 items-center justify-start gap-1 border-b border-border/80 px-3 sm:px-4"
        role="toolbar"
        aria-label="详情工具栏"
      >
        {currentIsImage ? (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="缩小图片"
              title="缩小图片"
              disabled={zoomScale <= 1}
              onClick={() => zoomRef.current?.zoomOut()}
            >
              <Minus />
            </Button>
            <span
              className="min-w-12 text-center font-mono text-xs tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {Math.round(zoomScale * 100)}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="放大图片"
              title="放大图片"
              disabled={zoomScale >= 8}
              onClick={() => zoomRef.current?.zoomIn()}
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="复位图片"
              title="复位图片"
              onClick={() => zoomRef.current?.reset()}
            >
              <RotateCcw />
            </Button>
          </>
        ) : null}

        <div className="ml-auto flex items-center gap-1">
          {posts.length > 0 ? (
            <span className="mr-2 font-mono text-xs tabular-nums text-subtle">
              {index + 1} / {posts.length}
            </span>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? '展开详情' : '收起详情'}
            title={collapsed ? '展开详情面板' : '收起详情面板'}
          >
            {collapsed ? <PanelRightOpen /> : <PanelRightClose />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => window.open(post.url, '_blank', 'noreferrer')}
            aria-label="在原站打开"
            title="在 X 打开"
          >
            <ExternalLink />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() =>
              readOnly
                ? triggerPublicDownload(post.id)
                : triggerDownload(post.id)
            }
            aria-label="下载素材"
            title="下载素材"
            disabled={post.status === 'failed' && media.length === 0}
          >
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="关闭"
            title="关闭 (Esc)"
          >
            <X />
          </Button>
        </div>
      </div>

      {/* Body */}
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Media pane — vertical flex keeps thumbnail strip cleanly below artwork */}
        <div
          className={cn(
            'relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden p-4 sm:p-8',
            !collapsed && 'max-h-[42svh] md:max-h-none md:pr-[25.5rem]',
          )}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
        >
          <div className="flex min-h-0 w-full flex-1 items-center justify-center">
            {currentMedia ? (
              <MediaView
                item={currentMedia}
                poster={post.poster_url}
                zoomRef={zoomRef}
                onScaleChange={setZoomScale}
              />
            ) : post.status === 'failed' ? (
              <div className="w-full max-w-md rounded-2xl border border-[#f4c7c9] bg-[#fdecec]/60 p-6 text-center dark:border-[#5c2b2b] dark:bg-[#2a1717] sm:p-8">
                <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-[#fdecec] text-[#a91d22] dark:bg-[#3b1c1c] dark:text-[#ff948e]">
                  <AlertTriangle className="size-5" />
                </span>
                <p className="mt-4 text-sm font-semibold text-[#7f1d1d] dark:text-[#fca5a5]">
                  下载失败
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a91d22] dark:text-[#ff948e]">
                  {errInfo?.summary || '无法解析或抓取该链接'}
                </p>
                {!readOnly && onRetryPost ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-5 gap-1.5"
                    disabled={busy}
                    onClick={() => onRetryPost(post)}
                  >
                    <RefreshCw className="size-3.5" />
                    重试下载
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="w-full max-w-lg rounded-2xl border border-border bg-[#f7f7f9] p-6 dark:bg-[#161618] sm:p-10">
                <p className="whitespace-pre-wrap break-words text-[16px] leading-[1.75] text-foreground sm:text-[18px]">
                  {post.text || '（纯文字推文）'}
                </p>
                {post.created_at ? (
                  <p className="mt-5 font-mono text-xs text-subtle">
                    {formatDate(post.created_at)}
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {/* Thumbnail strip sits cleanly below the artwork, never overlapping */}
          {media.length > 1 ? (
            <div
              className="no-scrollbar flex max-w-full shrink-0 items-center justify-center gap-2 overflow-x-auto rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm"
              aria-label="多帧缩略图"
            >
              {media.map((m, i) => (
                <button
                  type="button"
                  key={m.id ?? `${m.url}-${i}`}
                  onClick={() => setMediaIndex(i)}
                  aria-label={`查看第 ${i + 1} 个媒体`}
                  className={cn(
                    'size-10 shrink-0 overflow-hidden rounded-lg',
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

          {/* Prev / next */}
          <button
            type="button"
            onClick={prev}
            disabled={index <= 0}
            aria-label="上一条推文"
            title="上一条 (←)"
            className="absolute left-2 top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/92 text-foreground shadow-sm backdrop-blur-sm hover:bg-card disabled:pointer-events-none disabled:opacity-40 sm:left-4"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={next}
            disabled={index >= posts.length - 1}
            aria-label="下一条推文"
            title="下一条 (→)"
            className={cn(
              'absolute right-2 top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/92 text-foreground shadow-sm backdrop-blur-sm hover:bg-card disabled:pointer-events-none disabled:opacity-40 sm:right-4',
              !collapsed && 'md:right-[25.5rem]',
            )}
          >
            <ChevronRight className="size-5" />
          </button>
        </div>

        {/* Collapsible detail card */}
        {!collapsed ? (
          <aside className="flex min-h-0 flex-1 w-full shrink-0 flex-col overflow-y-auto border-t border-border bg-card md:absolute md:inset-y-4 md:right-4 md:z-30 md:flex-none md:w-[24rem] md:rounded-2xl md:border md:border-border md:shadow-[0_14px_40px_-14px_rgba(0,0,0,0.12)] dark:md:shadow-[0_20px_56px_-16px_rgba(0,0,0,0.7)]">
            <div className="flex items-start gap-3 p-4 pb-3">
              <Avatar className="size-10 ring-1 ring-black/[0.06] dark:ring-white/[0.12]">
                <AvatarImage src={post.author_avatar ?? undefined} alt="" />
                <AvatarFallback>
                  {(post.author_name || post.author_handle || '?')
                    .replace(/^@/, '')
                    .slice(0, 2)
                    .toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="truncate text-sm font-semibold">
                    {post.author_name || post.author_handle || '未知作者'}
                  </span>
                  {post.author_verified ? (
                    <BadgeCheck className="size-4 shrink-0 text-info" />
                  ) : null}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {post.author_handle
                    ? `@${post.author_handle.replace(/^@/, '')}`
                    : '—'}
                  {post.created_at ? ` · ${formatDate(post.created_at)}` : ''}
                </div>
              </div>
            </div>

            {/* Tags row with inline compact tag editor */}
            <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
              {post.tags?.length ? (
                post.tags.map((t) => {
                  const c = tagColor(t)
                  return (
                    <Badge
                      key={t}
                      variant="outline"
                      className={c ? 'tag-ink' : undefined}
                      style={
                        c
                          ? { ...tagInk(c), borderColor: hexToRgba(c, 0.5) }
                          : undefined
                      }
                    >
                      {t}
                    </Badge>
                  )
                })
              ) : (
                <Badge variant="outline" className="text-muted-foreground">
                  未归类
                </Badge>
              )}
              {!hasKindTag ? (
                <Badge variant="secondary">{mediaKindLabel}</Badge>
              ) : null}
              {post.status !== 'ready' ? (
                <Badge
                  variant={
                    post.status === 'failed' ? 'destructiveSoft' : 'secondary'
                  }
                >
                  {post.status === 'failed' ? '失败' : '处理中'}
                </Badge>
              ) : null}
              {!readOnly && onSaveTags ? (
                <PostTagEditor
                  key={post.id}
                  post={post}
                  tags={tags}
                  onSave={onSaveTags}
                  compact
                />
              ) : null}
            </div>

            <div className="flex-1 space-y-4 px-4 pb-4">
              {post.text ? (
                <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.7]">
                  {post.text}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Heart className="size-3.5" />
                  {formatCount(post.favorite_count ?? 0)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="size-3.5" />
                  {formatCount(post.reply_count ?? 0)}
                </span>
                {post.duration ? <span>{formatDuration(post.duration)}</span> : null}
                {post.total_size || post.size_bytes ? (
                  <span>
                    {formatSize(post.total_size ?? post.size_bytes ?? 0)}
                  </span>
                ) : null}
                {post.added_at ? (
                  <span>入库 {formatDate(post.added_at)}</span>
                ) : null}
              </div>

              {errInfo ? (
                <div className="space-y-2 rounded-lg border border-[#f4c7c9] bg-[#fdecec] p-3 text-xs text-[#a91d22] dark:border-[#5c2b2b] dark:bg-[#3b1c1c] dark:text-[#ff948e]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span className="font-medium">{errInfo.summary}</span>
                    </div>
                    {!readOnly && onRetryPost && currentMedia ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 shrink-0 gap-1 border-[#e6a4a7] bg-white/80 px-2 text-[11px] text-[#a91d22] hover:bg-white dark:border-[#6e3434] dark:bg-[#2a1717] dark:text-[#ff948e]"
                        disabled={busy}
                        onClick={() => onRetryPost(post)}
                      >
                        <RefreshCw className="size-3" />
                        重试
                      </Button>
                    ) : null}
                  </div>
                  {errInfo.detail !== errInfo.summary ? (
                    <details className="text-[11px] opacity-85">
                      <summary className="cursor-pointer select-none">
                        查看原始日志
                      </summary>
                      <pre className="mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[10.5px]">
                        {errInfo.detail}
                      </pre>
                    </details>
                  ) : null}
                </div>
              ) : null}

              {readOnly ? (
                post.note ? (
                  <>
                    <Separator />
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-muted-foreground">
                        备注
                      </div>
                      <p className="whitespace-pre-wrap text-sm">{post.note}</p>
                    </div>
                  </>
                ) : null
              ) : (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-muted-foreground">
                      备注
                    </div>
                    <Textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="给这条推文加个备注…"
                      rows={3}
                    />
                  </div>
                </>
              )}
            </div>

            {!readOnly && (
              <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border/80 bg-card p-4">
                <Button
                  variant={dirty ? 'default' : 'secondary'}
                  className="gap-1.5"
                  onClick={() => onSaveNote?.(post, note)}
                  disabled={!dirty || busy}
                >
                  <RefreshCw />
                  {dirty ? '保存备注' : '备注已同步'}
                </Button>
                <Button
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => onRetag?.(post)}
                  disabled={busy}
                >
                  <Sparkles />
                  重新归类
                </Button>
                <Button
                  variant="ghost"
                  className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive md:ml-auto"
                  onClick={() => onDelete?.(post)}
                  disabled={busy}
                >
                  <Trash2 />
                  删除
                </Button>
              </div>
            )}
          </aside>
        ) : null}
      </div>
    </div>
  )
}
