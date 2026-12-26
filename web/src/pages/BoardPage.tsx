import { useEffect, useRef } from 'react'
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react'

import { MasonryGrid } from '@/components/board/MasonryGrid'
import { PostCard } from '@/components/board/PostCard'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { Post } from '@/lib/types'

const SKELETON_HEIGHTS = [
  'h-72',
  'h-56',
  'h-64',
  'h-80',
  'h-60',
  'h-72',
  'h-52',
  'h-68',
]

export function BoardPage({
  posts,
  loading,
  loadingMore = false,
  hasMore = false,
  error,
  view,
  onOpen,
  onDelete,
  tagColor,
  onAdd,
  onLoadMore,
}: {
  posts: Post[]
  loading: boolean
  loadingMore?: boolean
  hasMore?: boolean
  error: string | null
  view: 'grid' | 'list'
  onOpen: (post: Post) => void
  onDelete: (post: Post) => void
  tagColor: (name: string) => string | undefined
  onAdd: () => void
  onLoadMore?: () => void
}) {
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !onLoadMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore()
      },
      { rootMargin: '600px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [onLoadMore])

  return (
    <div>
      <h1 className="sr-only">推文归档看板</h1>
      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && posts.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5 2xl:grid-cols-5">
          {SKELETON_HEIGHTS.map((h, i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <Skeleton className={`${h} w-full rounded-[14px] sm:rounded-[16px]`} />
              <Skeleton className="h-3.5 w-3/4 rounded-md" />
              <Skeleton className="h-3 w-1/2 rounded-md" />
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border py-24 text-center">
          <Inbox className="size-8 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">还没有推文</p>
            <p className="mt-1 text-xs text-muted-foreground">
              粘贴 X 链接开始归档你的视觉灵感库
            </p>
          </div>
          <Button size="sm" onClick={onAdd} className="mt-1 rounded-full px-4">
            添加推文
          </Button>
        </div>
      ) : view === 'grid' ? (
        <MasonryGrid>
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onOpen={onOpen}
              onDelete={onDelete}
              tagColor={tagColor}
              variant="grid"
              className="max-w-full"
            />
          ))}
        </MasonryGrid>
      ) : (
        <div className="mx-auto flex max-w-5xl flex-col gap-3">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onOpen={onOpen}
              onDelete={onDelete}
              tagColor={tagColor}
              variant="list"
            />
          ))}
        </div>
      )}

      <div ref={sentinelRef} className="h-px" aria-hidden="true" />

      {loadingMore ? (
        <div className="mt-8 flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          加载中…
        </div>
      ) : !hasMore && posts.length > 0 ? (
        <p className="mt-8 pb-4 text-center font-mono text-xs text-subtle">
          已加载全部 {posts.length} 条归档
        </p>
      ) : null}
    </div>
  )
}
