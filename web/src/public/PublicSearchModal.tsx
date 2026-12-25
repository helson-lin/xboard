import { useEffect, useRef } from 'react'
import { FileText, Film, Image as ImageIcon, Layers, Play, Search, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'

import { isVideoMedia } from '@/lib/format'
import type { Post, Tag } from '@/lib/types'
import { cn } from '@/lib/utils'

const KINDS: { value: string | null; label: string; icon: typeof Layers }[] = [
  { value: null, label: '全部媒介', icon: Layers },
  { value: 'image', label: '仅图片', icon: ImageIcon },
  { value: 'video', label: '仅视频', icon: Film },
]

export function PublicSearchModal({
  open,
  onClose,
  value,
  onChange,
  kind,
  onKind,
  tags,
  onPickTag,
  recentPosts = [],
  matchCount,
  onOpenPost,
}: {
  open: boolean
  onClose: () => void
  value: string
  onChange: (q: string) => void
  kind: string | null
  onKind: (kind: string | null) => void
  tags: Tag[]
  onPickTag: (name: string) => void
  recentPosts?: Post[]
  matchCount?: number
  onOpenPost?: (post: Post) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.style.overflow = prevOverflow
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="public-search-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/22 px-4 pt-[11svh] backdrop-blur-md dark:bg-black/55"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="搜索藏品"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_64px_-16px_rgba(0,0,0,0.16)] dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.65)]"
          >
            {/* Large Search Input */}
            <div className="flex items-center gap-3 border-b border-border px-4 sm:px-5">
              <Search className="size-4.5 shrink-0 text-subtle" />
              <input
                ref={inputRef}
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    onClose()
                  }
                }}
                placeholder="搜索设计、动效、作者 @handle 或推文 ID…"
                aria-label="搜索藏品"
                className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-subtle"
              />
              {value ? (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  aria-label="清空搜索"
                  className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>

            {/* Body */}
            <div className="space-y-5 p-4 sm:p-5">
              {/* Media Type */}
              <div>
                <p className="mb-2.5 text-[11.5px] font-medium text-subtle">
                  媒介类型
                </p>
                <div className="flex flex-wrap gap-2">
                  {KINDS.map((k) => {
                    const Icon = k.icon
                    const active = kind === k.value
                    return (
                      <button
                        key={k.label}
                        type="button"
                        onClick={() => {
                          onKind(k.value)
                          onClose()
                        }}
                        className={cn(
                          'inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium transition-colors',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary text-muted-foreground hover:bg-border hover:text-foreground',
                        )}
                      >
                        <Icon className="size-3.5" />
                        {k.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Topics */}
              {tags.length > 0 ? (
                <div>
                  <p className="mb-2.5 text-[11.5px] font-medium text-subtle">
                    内容主题
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        onClick={() => {
                          onPickTag(t.name)
                          onClose()
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-secondary px-3 text-[12.5px] text-foreground transition-colors hover:bg-border"
                      >
                        <span
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: t.color ?? 'var(--foreground)' }}
                        />
                        <span>{t.name}</span>
                        <span className="text-[11px] tabular-nums text-subtle">
                          {t.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Recent Visuals Preview */}
              {recentPosts.length > 0 && onOpenPost ? (
                <div>
                  <p className="mb-2.5 text-[11.5px] font-medium text-subtle">
                    最新收藏
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {recentPosts.slice(0, 4).map((p) => {
                      const first = p.media?.[0]
                      const isVid = first && isVideoMedia(first)
                      const thumb = isVid ? p.poster_url : first?.url
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onOpenPost(p)
                            onClose()
                          }}
                          title={p.text || p.author_handle || '查看作品'}
                          className="group/thumb relative aspect-[4/3] overflow-hidden rounded-xl bg-secondary transition-transform after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/[0.08] hover:scale-[1.02] dark:after:ring-white/[0.10]"
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              className="size-full object-cover object-top transition-transform duration-300 group-hover/thumb:scale-105"
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-subtle">
                              <FileText className="size-5" />
                            </div>
                          )}
                          {isVid ? (
                            <span className="absolute right-1.5 bottom-1.5 flex size-4.5 items-center justify-center rounded-full bg-white/92 text-[#111113] shadow-xs">
                              <Play className="ml-0.5 size-2.5 fill-current" />
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Footer Hints */}
            <div className="flex items-center justify-between border-t border-border bg-secondary/50 px-4 py-2.5 text-[11.5px] text-subtle sm:px-5">
              <span>
                {value.trim() && matchCount !== undefined
                  ? `已匹配 ${matchCount} 件收藏`
                  : '输入关键词实时筛选画廊'}
              </span>
              <span>Enter 确认 · Esc 关闭</span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
