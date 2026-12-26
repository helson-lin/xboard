import { memo, useCallback, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Maximize2,
  MoreHorizontal,
  Play,
  StickyNote,
  Trash2,
} from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { triggerDownload, triggerPublicDownload } from '@/lib/api'
import {
  formatDateTime,
  formatDuration,
  formatSize,
  formatSmartDate,
  humanizeError,
  isVideoMedia,
} from '@/lib/format'
import type { MediaItem, Post } from '@/lib/types'
import { cn } from '@/lib/utils'

interface PostCardProps {
  post: Post
  onOpen: (post: Post) => void
  onDelete?: (post: Post) => void
  tagColor: (name: string) => string | undefined
  className?: string
  readOnly?: boolean
  variant?: 'grid' | 'list'
}

/** Strip trailing X media t.co shortlinks so card captions stay clean. */
function cleanPreviewText(text?: string | null): string {
  if (!text) return ''
  return text
    .replace(/(?:\s*https?:\/\/t\.co\/[A-Za-z0-9]+)+\s*$/g, '')
    .trim()
}

function getKindLabel(kind?: string | null): string {
  if (kind === 'video') return '视频'
  if (kind === 'image') return '图片'
  if (kind === 'mixed') return '图文+视频'
  if (kind === 'gif') return '动图'
  return '文字'
}

function AuthorAvatarBadge({
  src,
  initial,
  className,
}: {
  src?: string | null
  initial: string
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn(
          'size-[22px] shrink-0 rounded-full object-cover ring-1 ring-black/[0.08] dark:ring-white/[0.16]',
          className,
        )}
      />
    )
  }
  return (
    <span
      className={cn(
        'flex size-[22px] shrink-0 items-center justify-center rounded-full bg-secondary text-[10.5px] font-semibold text-muted-foreground ring-1 ring-black/[0.06] dark:bg-white/[0.06] dark:ring-white/[0.16]',
        className,
      )}
      aria-hidden="true"
    >
      {initial}
    </span>
  )
}

/** Minimal frosted play affordance for video posters. */
function PlayOverlay({ duration }: { duration?: number | null }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-white/92 text-[#111113] shadow-[0_4px_14px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.09] backdrop-blur-md sm:size-11">
        <Play className="ml-0.5 size-4 fill-current" />
      </span>
      {duration ? (
        <span className="absolute right-2.5 bottom-2.5 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-white backdrop-blur-sm">
          {formatDuration(duration)}
        </span>
      ) : null}
    </div>
  )
}

/** Video media preview: muted loop on hover. */
function CardVideo({
  post,
  video,
  onOpen,
  compact = false,
  altText,
}: {
  post: Post
  video: MediaItem
  onOpen: (p: Post) => void
  compact?: boolean
  altText: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [active, setActive] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [naturalRatio, setNaturalRatio] = useState<number | null>(null)
  const aspectRatio =
    naturalRatio ??
    (video.width && video.height
      ? video.width / video.height
      : post.width && post.height
        ? post.width / post.height
        : 16 / 9)

  const play = useCallback(() => {
    setActive(true)
    const v = ref.current
    if (v) {
      v.muted = true
      v.play().catch(() => {})
    }
    setPlaying(true)
  }, [])

  const stop = useCallback(() => {
    const v = ref.current
    if (v) {
      v.pause()
      try {
        v.currentTime = 0
      } catch {
        /* ignore */
      }
    }
    setPlaying(false)
    setActive(false)
  }, [])

  const shouldMountVideo = active || !post.poster_url

  return (
    <button
      type="button"
      onClick={() => onOpen(post)}
      onMouseEnter={play}
      onMouseLeave={stop}
      onFocus={play}
      onBlur={stop}
      className="relative block max-h-[420px] w-full overflow-hidden bg-secondary"
      style={{ aspectRatio: compact ? 1 : aspectRatio }}
      aria-label={`播放视频：${altText}`}
    >
      {post.poster_url ? (
        <img
          src={post.poster_url}
          alt={altText}
          loading="lazy"
          className="size-full object-cover"
        />
      ) : null}
      {shouldMountVideo ? (
        <video
          ref={ref}
          src={video.url}
          muted
          loop
          playsInline
          autoPlay={active}
          preload={active ? 'auto' : 'metadata'}
          onLoadedMetadata={(event) => {
            const element = event.currentTarget
            if (element.videoWidth && element.videoHeight) {
              setNaturalRatio(element.videoWidth / element.videoHeight)
            }
          }}
          className={cn(
            'absolute inset-0 size-full object-cover transition-opacity duration-150',
            playing || !post.poster_url ? 'opacity-100' : 'opacity-0',
          )}
        />
      ) : null}
      {!playing ? <PlayOverlay duration={post.duration ?? video.duration} /> : null}
    </button>
  )
}

function CardActionsMenu({
  post,
  onOpen,
  onDelete,
  readOnly,
  triggerClassName,
}: {
  post: Post
  onOpen: (p: Post) => void
  onDelete?: (p: Post) => void
  readOnly?: boolean
  triggerClassName?: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label="更多操作"
          className={triggerClassName}
        >
          <MoreHorizontal className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="agndex-dashboard w-36">
        <DropdownMenuItem onClick={() => onOpen(post)}>
          <StickyNote className="size-4" />
          查看详情
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            readOnly ? triggerPublicDownload(post.id) : triggerDownload(post.id)
          }
        >
          <Download className="size-4" />
          下载素材
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.open(post.url, '_blank', 'noreferrer')}>
          <ExternalLink className="size-4" />
          在 X 打开
        </DropdownMenuItem>
        {!readOnly && onDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(post)}>
              <Trash2 className="size-4" />
              删除
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Frameless media surface: zero permanent arrows; hover reveals quiet controls. */
function PostMedia({
  post,
  onOpen,
  readOnly,
  onDelete,
  altText,
}: {
  post: Post
  onOpen: (p: Post) => void
  readOnly?: boolean
  onDelete?: (p: Post) => void
  altText: string
}) {
  const media = useMemo(
    () =>
      [...(post.media ?? [])]
        .filter((m) => m.kind === 'image' || m.kind === 'video' || m.kind === 'gif')
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [post.media],
  )
  const [selected, setSelected] = useState(0)
  const [isTall, setIsTall] = useState(false)
  const index = Math.min(selected, Math.max(0, media.length - 1))
  const item = media[index]
  const multiple = media.length > 1
  if (!item) return null

  const isVideo = isVideoMedia(item)

  return (
    <div className="relative w-full overflow-hidden rounded-[13px] bg-secondary after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/[0.08] dark:after:bg-black/[0.03] dark:after:ring-white/[0.12] dark:group-hover:after:bg-transparent sm:rounded-[16px]">
      {isVideo ? (
        <CardVideo
          key={item.url}
          post={post}
          video={item}
          onOpen={onOpen}
          compact={multiple}
          altText={altText}
        />
      ) : (
        <button
          type="button"
          onClick={() => onOpen(post)}
          className={cn(
            'block w-full overflow-hidden bg-secondary',
            multiple ? 'aspect-square' : 'max-h-[420px]',
          )}
          aria-label={`查看图片：${altText}`}
        >
          <img
            src={item.url}
            alt={altText}
            loading="lazy"
            onLoad={(e) => {
              const img = e.currentTarget
              if (!multiple && img.naturalWidth > 0) {
                setIsTall(img.naturalHeight / img.naturalWidth > 1.55)
              }
            }}
            className={cn(
              'block',
              multiple
                ? 'size-full object-cover object-top'
                : isTall
                  ? 'h-full max-h-[420px] w-full object-cover object-top'
                  : 'h-auto w-full',
            )}
          />
        </button>
      )}

      {/* Subtle hover scrim (desktop pointer hover only) */}
      <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-t from-black/45 via-transparent to-black/20 opacity-0 transition-opacity duration-100 group-hover:opacity-100 sm:block" />

      {/* Quiet default counter badge for multi-media (hides on hover when top-right actions show) */}
      {multiple ? (
        <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] tabular-nums text-white backdrop-blur-sm transition-opacity duration-100 sm:group-hover:opacity-0">
          {index + 1}/{media.length}
        </span>
      ) : null}

      {/* Tall image indicator */}
      {isTall && !multiple ? (
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
          长图
        </span>
      ) : null}

      {/* Hover-only carousel arrows (never clutter default state) */}
      {multiple ? (
        <>
          <button
            type="button"
            aria-label="上一张"
            onClick={(e) => {
              e.stopPropagation()
              setSelected((index - 1 + media.length) % media.length)
            }}
            className="absolute left-2.5 top-1/2 z-20 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#111113] opacity-0 shadow-md ring-1 ring-black/[0.06] transition-opacity duration-100 hover:bg-white group-hover:opacity-100 dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12] sm:flex"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="下一张"
            onClick={(e) => {
              e.stopPropagation()
              setSelected((index + 1) % media.length)
            }}
            className="absolute right-2.5 top-1/2 z-20 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#111113] opacity-0 shadow-md ring-1 ring-black/[0.06] transition-opacity duration-100 hover:bg-white group-hover:opacity-100 dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12] sm:flex"
          >
            <ChevronRight className="size-4" />
          </button>
        </>
      ) : null}

      {/* Hover Floating Actions (Desktop) */}
      <div className="absolute top-2.5 right-2.5 z-20 hidden items-center gap-1.5 opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-within:opacity-100 sm:flex">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            if (readOnly) triggerPublicDownload(post.id)
            else triggerDownload(post.id)
          }}
          aria-label="下载素材"
          title="下载素材"
          className="flex size-8 items-center justify-center rounded-full bg-white/92 text-[#111113] shadow-md ring-1 ring-black/[0.06] transition-colors duration-100 hover:bg-white dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12]"
        >
          <Download className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            window.open(post.url, '_blank', 'noreferrer')
          }}
          aria-label="在 X 打开"
          title="在 X 打开"
          className="flex size-8 items-center justify-center rounded-full bg-white/92 text-[#111113] shadow-md ring-1 ring-black/[0.06] transition-colors duration-100 hover:bg-white dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12]"
        >
          <ArrowUpRight className="size-3.5" />
        </button>
        {!readOnly && onDelete ? (
          <CardActionsMenu
            post={post}
            onOpen={onOpen}
            onDelete={onDelete}
            readOnly={readOnly}
            triggerClassName="flex size-8 items-center justify-center rounded-full bg-white/92 text-[#111113] shadow-md ring-1 ring-black/[0.06] transition-colors duration-100 hover:bg-white dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12]"
          />
        ) : null}
      </div>

      {/* Bottom-left hover "查看详情" pill */}
      {!isVideo ? (
        <button
          type="button"
          onClick={() => onOpen(post)}
          className="absolute bottom-2.5 left-2.5 z-20 hidden h-8 items-center rounded-full bg-white/94 px-3 text-[12px] font-semibold text-[#111113] opacity-0 shadow-md ring-1 ring-black/[0.06] transition-opacity duration-100 hover:bg-white group-hover:opacity-100 dark:bg-[#f5f5f7] dark:text-[#0d0d0f] sm:inline-flex"
        >
          查看详情
        </button>
      ) : null}
    </div>
  )
}

export const PostCard = memo(function PostCard({
  post,
  onOpen,
  onDelete,
  tagColor,
  className,
  readOnly,
  variant = 'grid',
}: PostCardProps) {
  const failed = post.status === 'failed'
  const mediaList = useMemo(
    () =>
      [...(post.media ?? [])]
        .filter((m) => m.kind === 'image' || m.kind === 'video' || m.kind === 'gif')
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [post.media],
  )
  const hasMedia = mediaList.length > 0
  const firstMedia = mediaList[0]

  const cleanedText = useMemo(() => cleanPreviewText(post.text), [post.text])
  const handle = post.author_handle?.replace(/^@/, '')
  const authorLabel = handle ? `@${handle}` : post.author_name || '未知作者'
  const authorInitial = (post.author_name || handle || 'X').charAt(0).toUpperCase()
  const firstTag = post.tags[0]
  const extraTags = post.tags.length > 1 ? post.tags.length - 1 : 0
  const tagDot = firstTag ? tagColor(firstTag) : undefined
  const kindLabel = getKindLabel(post.media_kind)
  const sizeNum = post.total_size ?? post.size_bytes
  const sizeText = sizeNum && sizeNum > 0 ? formatSize(sizeNum) : ''
  const dateLabel = formatSmartDate(post.created_at)
  const dateTitle = formatDateTime(post.created_at)
  const errInfo = useMemo(() => (failed ? humanizeError(post.error) : null), [failed, post.error])
  const altText = cleanedText ? cleanedText.slice(0, 60) : `${authorLabel}的${kindLabel}`

  // ---------------------------------------------------------------------------
  // Horizontal List Variant (Compact Archive Management Row)
  // ---------------------------------------------------------------------------
  if (variant === 'list') {
    const firstIsVideo = isVideoMedia(firstMedia)
    const thumbSrc = firstIsVideo
      ? post.poster_url || null
      : firstMedia?.url || null

    return (
      <article
        className={cn(
          'group flex items-center gap-3 rounded-[14px] border border-border bg-card p-3 transition-colors hover:border-border-strong sm:gap-4 sm:px-4',
          className,
        )}
      >
        <button
          type="button"
          onClick={() => onOpen(post)}
          className="relative h-[74px] w-[92px] shrink-0 overflow-hidden rounded-[10px] bg-secondary after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/[0.08] dark:after:bg-black/[0.03] dark:after:ring-white/[0.12] sm:h-[84px] sm:w-[104px]"
          aria-label="查看详情"
        >
          {thumbSrc ? (
            <img
              src={thumbSrc}
              alt={altText}
              loading="lazy"
              className="size-full object-cover"
            />
          ) : firstIsVideo && firstMedia ? (
            <>
              <video
                src={firstMedia.url}
                muted
                playsInline
                preload="metadata"
                className="size-full object-cover"
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                <span className="flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                  <Play className="ml-0.5 size-3 fill-current" />
                </span>
              </span>
            </>
          ) : failed ? (
            <div className="flex size-full items-center justify-center bg-[#fdecec] text-[#a91d22] dark:bg-[#3b1c1c] dark:text-[#ff948e]">
              <AlertTriangle className="size-5" />
            </div>
          ) : (
            <div className="flex size-full items-center justify-center bg-[#f7f7f9] text-xs font-medium text-subtle dark:bg-[#161618]">
              文字
            </div>
          )}
          {post.duration ? (
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/70 px-1.5 py-0.5 font-mono text-[9.5px] text-white">
              {formatDuration(post.duration)}
            </span>
          ) : mediaList.length > 1 ? (
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/70 px-1.5 py-0.5 font-mono text-[9.5px] text-white">
              {mediaList.length} 图
            </span>
          ) : null}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
            {firstTag ? (
              <span className="inline-flex shrink-0 items-center gap-1">
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: tagDot ?? 'var(--brand)' }}
                />
                <span>{firstTag}</span>
                {extraTags > 0 ? <span className="opacity-65">+{extraTags}</span> : null}
              </span>
            ) : null}
            {firstTag ? <span className="opacity-40">·</span> : null}
            <span className="truncate">{authorLabel}</span>
            {dateLabel ? (
              <>
                <span className="opacity-40">·</span>
                <span
                  className="shrink-0 font-mono text-[11px] tabular-nums"
                  title={dateTitle}
                >
                  {dateLabel}
                </span>
              </>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onOpen(post)}
            className="mt-1 block w-full truncate text-left text-[14px] font-medium text-foreground hover:underline"
          >
            {cleanedText || (failed ? '下载失败的归档链接' : `${authorLabel}的${kindLabel}归档`)}
          </button>

          {post.note ? (
            <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
              {post.note}
            </p>
          ) : errInfo ? (
            <p
              className="mt-0.5 truncate text-[12px] text-[#a91d22] dark:text-[#ff948e]"
              title={errInfo.detail}
            >
              {errInfo.summary}
            </p>
          ) : (
            <p className="mt-0.5 font-mono text-[11px] text-subtle sm:hidden">
              {sizeText ? `${kindLabel} · ${sizeText}` : kindLabel}
            </p>
          )}
        </div>

        {/* Mobile visible compact actions */}
        <div className="flex shrink-0 items-center gap-1 sm:hidden">
          {!failed ? (
            <button
              type="button"
              onClick={() =>
                readOnly ? triggerPublicDownload(post.id) : triggerDownload(post.id)
              }
              aria-label="下载素材"
              className="flex size-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <Download className="size-4" />
            </button>
          ) : null}
          <CardActionsMenu
            post={post}
            onOpen={onOpen}
            onDelete={onDelete}
            readOnly={readOnly}
            triggerClassName="flex size-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
          />
        </div>

        {/* Desktop actions */}
        <div className="hidden shrink-0 items-center gap-4 sm:flex">
          <span className="font-mono text-[12px] tabular-nums text-subtle">
            {sizeText ? `${kindLabel} · ${sizeText}` : kindLabel}
          </span>
          <div className="flex items-center gap-1.5">
            {!failed ? (
              <button
                type="button"
                onClick={() =>
                  readOnly ? triggerPublicDownload(post.id) : triggerDownload(post.id)
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground transition-colors hover:border-border-strong hover:bg-secondary"
              >
                <Download className="size-3.5" />
                <span>下载</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onOpen(post)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground transition-colors hover:border-border-strong hover:bg-secondary"
            >
              <Maximize2 className="size-3" />
              <span>详情</span>
            </button>
            {!readOnly && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(post)}
                aria-label="删除"
                className="flex size-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </article>
    )
  }

  // ---------------------------------------------------------------------------
  // Frameless Mobbin × TopInspo Grid Tile
  // ---------------------------------------------------------------------------
  const isBareFailed = failed && !hasMedia && !cleanedText

  return (
    <article className={cn('group flex w-full flex-col self-start', className)}>
      {hasMedia ? (
        <PostMedia
          post={post}
          onOpen={onOpen}
          readOnly={readOnly}
          onDelete={onDelete}
          altText={altText}
        />
      ) : isBareFailed ? (
        /* Integrated soft-destructive card for failed downloads without media/text */
        <button
          type="button"
          onClick={() => onOpen(post)}
          title={errInfo?.detail}
          className="relative flex min-h-[168px] w-full flex-col justify-between rounded-[13px] border border-[#f4c7c9] bg-[#fdecec]/60 p-4 text-left transition-colors duration-100 hover:border-[#e6a4a7] dark:border-[#5c2b2b] dark:bg-[#2a1717] sm:min-h-[192px] sm:rounded-[16px] sm:p-5"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fdecec] px-2 py-0.5 text-[11px] font-medium text-[#a91d22] dark:bg-[#3b1c1c] dark:text-[#ff948e]">
              <AlertTriangle className="size-3 shrink-0" />
              下载失败
            </span>
            <p className="mt-3 line-clamp-2 text-[13.5px] font-medium leading-relaxed text-[#7f1d1d] dark:text-[#fca5a5]">
              {errInfo?.summary || '无法解析或抓取该链接'}
            </p>
          </div>
          <span className="mt-4 font-mono text-[10.5px] tracking-[0.06em] text-[#a91d22]/80 dark:text-[#ff948e]/80">
            {dateLabel ? `FAILED · ${dateLabel}` : '点击查看详情或重试'}
          </span>
        </button>
      ) : (
        /* Clean Pure-Text Card */
        <button
          type="button"
          onClick={() => onOpen(post)}
          className="relative flex min-h-[180px] w-full flex-col justify-between rounded-[13px] border border-border bg-[#f7f7f9] p-5 text-left transition-colors duration-100 hover:border-border-strong hover:bg-[#f2f2f5] dark:bg-[#161618] dark:hover:bg-[#1b1b1e] sm:min-h-[210px] sm:rounded-[16px] sm:p-6"
        >
          <p className="line-clamp-6 break-words whitespace-pre-wrap text-[14.5px] leading-[1.68] text-foreground sm:text-[15px]">
            {cleanedText || '（纯文字推文）'}
          </p>
          <div className="mt-4 flex items-center justify-between gap-2 text-[11px] text-subtle">
            <span>纯文字</span>
            <span className="tabular-nums" title={dateTitle || undefined}>
              {dateLabel}
            </span>
          </div>
        </button>
      )}

      {failed && !isBareFailed && errInfo ? (
        <div
          className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#f4c7c9] bg-[#fdecec] px-2.5 py-1.5 text-[11px] text-[#a91d22] dark:border-[#5c2b2b] dark:bg-[#3b1c1c] dark:text-[#ff948e]"
          title={errInfo.detail}
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span className="line-clamp-2 min-w-0">{errInfo.summary}</span>
        </div>
      ) : null}

      {/* Clean Outside Micro-Caption Row (2-line airy layout on mobile, single row on sm+) */}
      <div className="flex flex-col gap-1 px-0.5 pt-2 sm:flex-row sm:items-start sm:justify-between sm:gap-2 sm:px-1 sm:pt-2.5">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-1 sm:items-start sm:gap-2">
          <button
            type="button"
            onClick={() => onOpen(post)}
            className="flex min-w-0 flex-1 items-start gap-2 text-left outline-none"
          >
            <AuthorAvatarBadge
              src={post.author_avatar}
              initial={authorInitial}
              className="mt-0.5 hidden sm:flex"
            />
            <div className="min-w-0 flex-1">
              {hasMedia && cleanedText ? (
                <div className="truncate text-[12.5px] font-medium leading-snug text-foreground sm:text-[13px]">
                  {cleanedText}
                </div>
              ) : (
                <div className="truncate text-[12.5px] font-medium leading-snug text-foreground sm:text-[13px]">
                  {authorLabel}
                </div>
              )}
              <div className="mt-0.5 hidden items-center gap-1.5 truncate text-[11.5px] text-muted-foreground sm:flex">
                {hasMedia && cleanedText ? (
                  <span className="truncate">{authorLabel}</span>
                ) : (
                  <span className="shrink-0">{kindLabel}</span>
                )}
                {dateLabel ? (
                  <>
                    <span aria-hidden="true" className="text-subtle">·</span>
                    <span
                      className="shrink-0 font-mono text-[10.5px] tabular-nums"
                      title={dateTitle}
                    >
                      {dateLabel}
                    </span>
                  </>
                ) : null}
              </div>
              {post.note ? (
                <p className="mt-1 hidden line-clamp-1 text-[11.5px] text-subtle sm:block">
                  {post.note}
                </p>
              ) : null}
            </div>
          </button>

          {/* Mobile-only card actions trigger on row 1 */}
          <CardActionsMenu
            post={post}
            onOpen={onOpen}
            onDelete={onDelete}
            readOnly={readOnly}
            triggerClassName="flex size-8 -mr-1.5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:hidden"
          />
        </div>

        {/* Mobile row 2: @handle · date + compact tag pill */}
        <div className="flex min-w-0 items-center justify-between gap-1.5 sm:hidden">
          <div className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
            {hasMedia && cleanedText ? (
              <span className="truncate">{authorLabel}</span>
            ) : (
              <span className="shrink-0">{kindLabel}</span>
            )}
            {dateLabel ? (
              <>
                <span aria-hidden="true" className="text-subtle">·</span>
                <span
                  className="shrink-0 font-mono text-[10.5px] tabular-nums"
                  title={dateTitle}
                >
                  {dateLabel}
                </span>
              </>
            ) : null}
          </div>
          {firstTag ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {tagDot ? (
                <span
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tagDot }}
                />
              ) : null}
              <span className="max-w-[56px] truncate">{firstTag}</span>
            </span>
          ) : null}
        </div>

        {/* Desktop tag pill */}
        {firstTag ? (
          <span className="mt-0.5 hidden shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground sm:inline-flex">
            {tagDot ? (
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: tagDot }}
              />
            ) : null}
            <span className="max-w-[76px] truncate">{firstTag}</span>
          </span>
        ) : null}
      </div>
    </article>
  )
})
