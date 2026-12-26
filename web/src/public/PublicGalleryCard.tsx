import { memo, useCallback, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Link2,
  MoreHorizontal,
  Play,
  StickyNote,
} from 'lucide-react'
import { motion } from 'motion/react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/components/ui/toast'
import { triggerPublicDownload } from '@/lib/api'
import {
  formatDateTime,
  formatDuration,
  formatSmartDate,
  isVideoMedia,
} from '@/lib/format'
import type { MediaItem, Post } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Auto-generated media/language/resolution tags kept out of topic filter rails. */
export const SYSTEM_TAGS = new Set([
  '英文',
  '中文',
  '日文',
  '图片',
  '视频',
  '短视频',
  '长视频',
  '纯文字',
  '1080P',
  '4K',
  '2K',
  '720P',
])

function cleanPreviewText(text?: string | null): string {
  if (!text) return ''
  return text
    .replace(/(?:\s*https?:\/\/t\.co\/[A-Za-z0-9]+)+\s*$/g, '')
    .trim()
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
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

function CircularAvatar({
  src,
  initial,
}: {
  src?: string | null
  initial: string
}) {
  const [failed, setFailed] = useState(false)
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="size-[18px] shrink-0 rounded-full object-cover ring-1 ring-black/[0.08] dark:ring-white/[0.16]"
      />
    )
  }
  return (
    <span
      className="flex size-[18px] shrink-0 items-center justify-center rounded-full bg-secondary text-[9px] font-semibold text-muted-foreground ring-1 ring-black/[0.06] dark:bg-white/[0.06] dark:ring-white/[0.16]"
      aria-hidden="true"
    >
      {initial}
    </span>
  )
}

function computeAspectRatio(
  post: Post,
  item: MediaItem | undefined,
  multiple: boolean,
): { ratio: number; isTall: boolean } {
  const w = item?.width ?? post.width
  const h = item?.height ?? post.height
  if (item && isVideoMedia(item)) {
    const raw = w && h ? w / h : 16 / 9
    return { ratio: clamp(raw, 0.65, 1.9), isTall: false }
  }
  if (multiple) {
    const raw = w && h ? w / h : 1
    return { ratio: clamp(raw, 0.78, 1.25), isTall: Boolean(w && h && h / w > 1.55) }
  }
  if (w && h && w > 0 && h > 0) {
    const raw = w / h
    return { ratio: clamp(raw, 0.68, 1.85), isTall: h / w > 1.55 }
  }
  return { ratio: 4 / 3, isTall: false }
}

function GalleryVideo({
  post,
  video,
  ratio,
  altText,
  mode,
  onOpen,
}: {
  post: Post
  video: MediaItem
  ratio: number
  altText: string
  mode: 'gallery' | 'wall'
  onOpen: (p: Post) => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [active, setActive] = useState(false)
  const [playing, setPlaying] = useState(false)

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
  const duration = post.duration ?? video.duration

  return (
    <button
      type="button"
      onClick={() => onOpen(post)}
      onMouseEnter={play}
      onMouseLeave={stop}
      onFocus={play}
      onBlur={stop}
      className="relative block w-full overflow-hidden bg-secondary"
      style={{ aspectRatio: ratio }}
      aria-label={`播放视频：${altText}`}
    >
      {post.poster_url ? (
        <img
          src={post.poster_url}
          alt={altText}
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.015]"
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
          className={cn(
            'absolute inset-0 size-full object-cover transition-opacity duration-300',
            playing || !post.poster_url ? 'opacity-100' : 'opacity-0',
          )}
        />
      ) : null}

      {/* Frosted white play pill */}
      {!playing ? (
        <div className="pointer-events-none absolute inset-0 z-[3] flex items-center justify-center">
          <span
            className={cn(
              'flex items-center justify-center rounded-full bg-white/92 text-[#111113] shadow-[0_4px_14px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.09] backdrop-blur-md transition-transform duration-200 group-hover:scale-105',
              mode === 'wall' ? 'size-9 opacity-85 group-hover:opacity-100' : 'size-11',
            )}
          >
            <Play className={cn('ml-0.5 fill-current', mode === 'wall' ? 'size-3.5' : 'size-4')} />
          </span>
        </div>
      ) : (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 z-[3] inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.12em] text-white uppercase backdrop-blur-md">
          <span className="size-1.5 animate-pulse rounded-full bg-[#30d158]" />
          PREVIEW
        </span>
      )}

      {duration ? (
        <span
          className={cn(
            'pointer-events-none absolute right-2.5 bottom-2.5 z-[3] rounded-full bg-black/75 px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-white backdrop-blur-md transition-opacity duration-200',
            mode === 'wall' && 'opacity-0 sm:group-hover:opacity-100',
          )}
        >
          {formatDuration(duration)}
        </span>
      ) : null}
    </button>
  )
}

export const PublicGalleryCard = memo(function PublicGalleryCard({
  post,
  mode,
  onOpen,
  onFilterAuthor,
  onFilterTag,
  tagColor,
}: {
  post: Post
  index: number
  mode: 'gallery' | 'wall'
  onOpen: (post: Post) => void
  onFilterAuthor: (handle: string) => void
  onFilterTag: (tag: string) => void
  tagColor: (name: string) => string | undefined
}) {
  const toast = useToast()
  const [selected, setSelected] = useState(0)
  const [copied, setCopied] = useState(false)
  const [measuredTall, setMeasuredTall] = useState(false)

  const media = useMemo(
    () =>
      [...(post.media ?? [])]
        .filter((m) => m.kind === 'image' || m.kind === 'video' || m.kind === 'gif')
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [post.media],
  )
  const hasMedia = media.length > 0
  const frameIndex = Math.min(selected, Math.max(0, media.length - 1))
  const item = media[frameIndex]
  const multiple = media.length > 1
  const itemIsVideo = Boolean(item && isVideoMedia(item))
  const { ratio, isTall: metaTall } = computeAspectRatio(post, media[0], multiple)
  const isTall = metaTall || measuredTall

  const cleanedText = useMemo(() => cleanPreviewText(post.text), [post.text])
  const handle = post.author_handle?.replace(/^@/, '') || null
  const authorLabel = handle ? `@${handle}` : post.author_name || '未知作者'
  const authorInitial = (post.author_name || handle || 'X').charAt(0).toUpperCase()
  const topicTag = post.tags.find((t) => !SYSTEM_TAGS.has(t))
  const tagDot = topicTag ? tagColor(topicTag) : undefined
  const dateLabel = formatSmartDate(post.created_at)
  const dateTitle = formatDateTime(post.created_at)
  const altText = cleanedText ? cleanedText.slice(0, 60) : `${authorLabel} 作品`

  const handleCopy = async (e?: React.MouseEvent) => {
    e?.stopPropagation()
    const ok = await copyUrl(post.url)
    if (ok) {
      setCopied(true)
      toast.success('已复制原推文链接', { id: 'copy-link' })
      window.setTimeout(() => setCopied(false), 1600)
    } else {
      toast.error('复制失败，请手动打开链接', { id: 'copy-link' })
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.18,
        delay: 0,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="group flex w-full flex-col self-start"
    >
      {/* Artwork Frame */}
      {hasMedia && item ? (
        <div
          className={cn(
            'relative w-full overflow-hidden bg-secondary transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/[0.08] dark:after:bg-black/[0.035] dark:after:ring-white/[0.12] dark:group-hover:after:bg-transparent',
            mode === 'wall'
              ? 'rounded-xl group-hover:shadow-[0_10px_24px_-12px_rgba(0,0,0,0.16)] dark:group-hover:shadow-[0_12px_28px_-12px_rgba(0,0,0,0.65)]'
              : 'rounded-[14px] group-hover:-translate-y-0.5 group-hover:shadow-[0_14px_30px_-14px_rgba(0,0,0,0.16)] dark:group-hover:shadow-[0_16px_36px_-14px_rgba(0,0,0,0.7)] sm:rounded-2xl',
          )}
        >
          {itemIsVideo ? (
            <GalleryVideo
              key={item.url}
              post={post}
              video={item}
              ratio={ratio}
              altText={altText}
              mode={mode}
              onOpen={onOpen}
            />
          ) : (
            <button
              type="button"
              onClick={() => onOpen(post)}
              className="block w-full overflow-hidden bg-secondary"
              style={{ aspectRatio: ratio }}
              aria-label={`查看作品：${altText}`}
            >
              <img
                src={item.url}
                alt={altText}
                loading="lazy"
                onLoad={(e) => {
                  const img = e.currentTarget
                  if (!multiple && img.naturalWidth > 0) {
                    setMeasuredTall(img.naturalHeight / img.naturalWidth > 1.55)
                  }
                }}
                className="size-full object-cover object-top transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.015]"
              />
            </button>
          )}

          {/* Subtle scrim only when needed for hover caption / scrubber legibility */}
          {(mode === 'wall' || (multiple && !itemIsVideo)) ? (
            <div
              className={cn(
                'pointer-events-none absolute inset-0 z-[3] hidden opacity-0 transition-opacity duration-250 group-hover:opacity-100 sm:block',
                mode === 'wall'
                  ? 'bg-gradient-to-t from-black/68 via-black/10 to-transparent'
                  : 'bg-gradient-to-t from-black/32 via-transparent to-transparent',
              )}
            />
          ) : null}

          {/* Multi-image compact counter */}
          {multiple ? (
            <span
              className={cn(
                'pointer-events-none absolute top-2.5 right-2.5 z-[4] rounded-full bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white backdrop-blur-md transition-opacity duration-150 sm:px-2 sm:text-[10.5px] sm:group-hover:opacity-0',
                mode === 'wall' && 'opacity-0',
              )}
            >
              {frameIndex + 1}/{media.length}
            </span>
          ) : null}

          {/* Tall image cue */}
          {isTall && !itemIsVideo && !multiple ? (
            <span
              className={cn(
                'pointer-events-none absolute right-2.5 bottom-2.5 z-[4] rounded-full bg-black/75 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-md transition-opacity duration-200',
                mode === 'wall' && 'opacity-0',
              )}
            >
              长图
            </span>
          ) : null}

          {/* Desktop hover frosted-white floating action pill */}
          <div className="absolute top-2.5 right-2.5 z-20 hidden items-center gap-0.5 rounded-full bg-white/92 p-1 text-[#111113] opacity-0 shadow-[0_4px_16px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06] backdrop-blur-md transition-all duration-200 group-hover:opacity-100 group-focus-within:opacity-100 dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12] sm:flex">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                triggerPublicDownload(post.id)
              }}
              aria-label="下载原素材"
              title="下载原素材"
              className="flex size-7 items-center justify-center rounded-full transition-colors hover:bg-black/[0.06] dark:hover:bg-white/[0.12]"
            >
              <Download className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => void handleCopy(e)}
              aria-label="复制链接"
              title="复制原推文链接"
              className="flex size-7 items-center justify-center rounded-full transition-colors hover:bg-black/[0.06] dark:hover:bg-white/[0.12]"
            >
              {copied ? (
                <Check className="size-3.5 text-[#16a34a] dark:text-[#4ade80]" />
              ) : (
                <Link2 className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                window.open(post.url, '_blank', 'noreferrer')
              }}
              aria-label="在 X 打开"
              title="在 X 打开"
              className="flex size-7 items-center justify-center rounded-full transition-colors hover:bg-black/[0.06] dark:hover:bg-white/[0.12]"
            >
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>

          {/* Multi-image carousel hover chevrons */}
          {multiple ? (
            <>
              <button
                type="button"
                aria-label="上一张"
                onClick={(e) => {
                  e.stopPropagation()
                  setSelected((frameIndex - 1 + media.length) % media.length)
                }}
                className="absolute left-2.5 top-1/2 z-20 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#111113] opacity-0 shadow-[0_4px_14px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06] backdrop-blur-md transition-all duration-200 hover:bg-white group-hover:opacity-100 dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12] dark:hover:bg-[#26262b] sm:flex"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                aria-label="下一张"
                onClick={(e) => {
                  e.stopPropagation()
                  setSelected((frameIndex + 1) % media.length)
                }}
                className="absolute right-2.5 top-1/2 z-20 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-[#111113] opacity-0 shadow-[0_4px_14px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06] backdrop-blur-md transition-all duration-200 hover:bg-white group-hover:opacity-100 dark:bg-[#1c1c20]/90 dark:text-[#f5f5f7] dark:ring-white/[0.12] dark:hover:bg-[#26262b] sm:flex"
              >
                <ChevronRight className="size-4" />
              </button>
            </>
          ) : null}

          {/* Multi-image hairline scrubber bar on hover (desktop) */}
          {multiple && !itemIsVideo ? (
            <div
              className={cn(
                'absolute inset-x-3 z-20 hidden items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 sm:flex',
                mode === 'wall' ? 'bottom-12' : 'bottom-3',
              )}
              aria-label="图片帧切换"
            >
              {media.map((m, idx) => (
                <button
                  key={m.id ?? `${m.url}-${idx}`}
                  type="button"
                  aria-label={`切换到第 ${idx + 1} 张`}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelected(idx)
                  }}
                  onMouseEnter={() => setSelected(idx)}
                  className="group/seg flex h-4 flex-1 items-center"
                >
                  <span
                    className={cn(
                      'block h-[2.5px] w-full rounded-full transition-all duration-200',
                      idx === frameIndex
                        ? 'bg-white shadow-xs'
                        : 'bg-white/45 group-hover/seg:bg-white/80',
                    )}
                  />
                </button>
              ))}
            </div>
          ) : null}

          {/* Wall mode bottom hover caption */}
          {mode === 'wall' ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 hidden flex-col justify-end p-3 text-white opacity-0 transition-opacity duration-250 group-hover:opacity-100 sm:flex">
              <span className="truncate text-[11px] font-medium text-white/80">
                {authorLabel}
              </span>
              {cleanedText ? (
                <p className="mt-0.5 truncate text-[12.5px] font-medium leading-snug text-white">
                  {cleanedText}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        /* Clean Pure-Text Card */
        <button
          type="button"
          onClick={() => onOpen(post)}
          className={cn(
            'relative flex min-h-[196px] w-full flex-col justify-between border border-border bg-[#f7f7f9] p-5 text-left transition-all duration-300 hover:border-border-strong hover:bg-[#f2f2f5] dark:bg-[#161618] dark:hover:bg-[#1b1b1e] sm:min-h-[220px] sm:p-6',
            mode === 'wall' ? 'rounded-xl' : 'rounded-[14px] sm:rounded-2xl',
          )}
        >
          <p className="line-clamp-6 whitespace-pre-wrap break-words text-[14.5px] leading-[1.68] text-foreground">
            {cleanedText || '（纯文字灵感）'}
          </p>
          <div className="mt-5 flex items-center justify-between gap-2 text-[11px] text-subtle">
            <span>纯文字</span>
            <span className="tabular-nums" title={dateTitle || undefined}>
              {dateLabel}
            </span>
          </div>
        </button>
      )}

      {/* Clean Modern Caption Stack (gallery mode only) */}
      {mode === 'gallery' ? (
        <div className="flex flex-col gap-1.5 px-0.5 pt-2.5 sm:px-1">
          {/* Row 1: Sans Title + Mobile Action Menu */}
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => onOpen(post)}
              title={cleanedText || authorLabel}
              className="min-w-0 flex-1 truncate text-left text-[13.5px] font-medium leading-snug tracking-[-0.01em] text-foreground outline-none transition-colors hover:text-foreground/75"
            >
              {hasMedia && cleanedText ? cleanedText : authorLabel}
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="更多操作"
                  className="-mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:hidden"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="agndex-dashboard public-gallery w-36">
                <DropdownMenuItem onClick={() => onOpen(post)}>
                  <StickyNote className="size-4" />
                  查看详情
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => triggerPublicDownload(post.id)}>
                  <Download className="size-4" />
                  下载原素材
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleCopy()}>
                  <Link2 className="size-4" />
                  复制链接
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.open(post.url, '_blank', 'noreferrer')}>
                  <ExternalLink className="size-4" />
                  在 X 打开
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Row 2: Avatar + Creator + Date + Minimal Topic Pill */}
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <CircularAvatar src={post.author_avatar} initial={authorInitial} />
              {handle ? (
                <button
                  type="button"
                  onClick={() => onFilterAuthor(handle)}
                  className="truncate transition-colors hover:text-foreground"
                  title={`筛选 @${handle} 的全部收藏`}
                >
                  {authorLabel}
                </button>
              ) : (
                <span className="truncate">{authorLabel}</span>
              )}
              {dateLabel ? (
                <>
                  <span aria-hidden="true" className="text-subtle">·</span>
                  <span
                    className="shrink-0 tabular-nums text-subtle"
                    title={dateTitle}
                  >
                    {dateLabel}
                  </span>
                </>
              ) : null}
            </div>

            {topicTag ? (
              <button
                type="button"
                onClick={() => onFilterTag(topicTag)}
                className="hidden shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-border hover:text-foreground sm:inline-flex"
                title={`按「${topicTag}」筛选`}
              >
                {tagDot ? (
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tagDot }}
                  />
                ) : null}
                <span className="max-w-[74px] truncate">{topicTag}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </motion.article>
  )
})
