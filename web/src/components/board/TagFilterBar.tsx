import {
  LayoutGrid,
  RotateCcw,
  Rows3,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { SORT_OPTIONS } from '@/lib/format'
import type { Filters, MediaKind, SortKey, Tag } from '@/lib/types'
import { cn } from '@/lib/utils'

const KINDS: { value: MediaKind | 'all'; label: string }[] = [
  { value: 'all', label: '全部类型' },
  { value: 'video', label: '仅视频' },
  { value: 'image', label: '仅图片' },
  { value: 'text', label: '仅纯文字' },
]

export function TagFilterBar({
  tags,
  untagged,
  filters,
  tagCounts,
  sort,
  view,
  onQ,
  onToggleTag,
  onKind,
  onSort,
  onView,
  onReset,
  onRetagAll,
  busy,
  loading,
}: {
  tags: Tag[]
  untagged: number
  filters: Filters
  tagCounts: Record<string, number>
  sort: SortKey
  view: 'grid' | 'list'
  onQ: (q: string) => void
  onToggleTag: (name: string) => void
  onKind: (kind: MediaKind | null) => void
  onSort: (s: SortKey) => void
  onView: (v: 'grid' | 'list') => void
  onReset: () => void
  onRetagAll: () => void
  busy: boolean
  loading: boolean
}) {
  const dirty =
    filters.tag !== null || filters.kind !== null || filters.q.trim() !== ''
  const activeFilterCount =
    (filters.kind !== null ? 1 : 0) + (filters.tag !== null ? 1 : 0)

  return (
    <div className="sticky top-[56px] z-20 border-b border-border/75 bg-white/90 backdrop-blur-md dark:bg-[#0d0d0f]/88 lg:top-[62px]">
      {/* Mobile / Tablet Search Row (hidden on lg where centered global search is shown) */}
      <div className="flex items-center gap-2 px-4 pt-2.5 sm:px-6 lg:hidden">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            data-board-search
            type="text"
            value={filters.q}
            onChange={(e) => onQ(e.target.value)}
            placeholder="搜索推文、作者或标签…"
            aria-label="搜索推文、作者或标签"
            className="h-9 w-full rounded-full border border-transparent bg-secondary pl-9 pr-8 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground/50 focus:bg-card focus:ring-[3px] focus:ring-ring/12 dark:focus:ring-ring/20"
          />
          {filters.q ? (
            <button
              type="button"
              onClick={() => onQ('')}
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        <Select value={sort} onValueChange={(v) => onSort(v as SortKey)}>
          <SelectTrigger
            className="h-9 w-auto min-w-[116px] shrink-0 rounded-full border-border bg-card text-xs"
            aria-label="排序"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="agndex-dashboard">
            {SORT_OPTIONS.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Single-Row Filter & Category Rail */}
      <div className="flex h-[54px] items-center gap-2.5 px-4 sm:px-6 lg:px-8">
        {/* Filter Dropdown (Media Kind + Mobile View Mode + Retag All + Reset) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                filters.kind !== null
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-card text-foreground hover:border-border-strong',
              )}
            >
              <SlidersHorizontal className="size-3.5" />
              <span>筛选</span>
              {activeFilterCount > 0 ? (
                <span className="ml-0.5 rounded-full bg-background/20 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-current">
                  {activeFilterCount}
                </span>
              ) : null}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="agndex-dashboard w-48">
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              媒体类型
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={filters.kind ?? 'all'}
              onValueChange={(v) => onKind(v === 'all' ? null : (v as MediaKind))}
            >
              {KINDS.map((k) => (
                <DropdownMenuRadioItem key={k.value} value={k.value}>
                  {k.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>

            <div className="lg:hidden">
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                视图模式
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={view}
                onValueChange={(v) => onView(v as 'grid' | 'list')}
              >
                <DropdownMenuRadioItem value="grid">
                  画廊网格
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="list">
                  横向列表
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </div>

            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onRetagAll} disabled={busy}>
              <Sparkles className="size-4" />
              <span>全部重新归类</span>
            </DropdownMenuItem>
            {dirty ? (
              <DropdownMenuItem onClick={onReset}>
                <RotateCcw className="size-4" />
                <span>重置所有筛选</span>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>

        <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />

        {/* Horizontal Scrollable Category / Tag Pills with right-edge scroll cue */}
        <div
          className="no-scrollbar scroll-fade-x flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-7"
          aria-label="标签筛选"
        >
          <button
            type="button"
            onClick={() => {
              if (filters.tag !== null) onToggleTag(filters.tag)
            }}
            className={cn(
              'inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-[13px] transition-colors',
              filters.tag === null
                ? 'bg-primary font-medium text-primary-foreground'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
            )}
          >
            全部
          </button>

          {loading && tags.length === 0 ? (
            <>
              <Skeleton className="h-8 w-16 shrink-0 rounded-full" />
              <Skeleton className="h-8 w-20 shrink-0 rounded-full" />
              <Skeleton className="h-8 w-14 shrink-0 rounded-full" />
            </>
          ) : null}

          {tags
            .filter((t) => (tagCounts[t.name] ?? t.count) > 0 || filters.tag === t.name)
            .map((t) => {
              const active = filters.tag === t.name
              const count = tagCounts[t.name] ?? t.count
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => onToggleTag(t.name)}
                  className={cn(
                    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors',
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
                        : (t.color ?? 'var(--brand)'),
                    }}
                  />
                  <span>{t.name}</span>
                  <span
                    className={cn(
                      'font-mono text-[11px] tabular-nums',
                      active ? 'text-primary-foreground/90' : 'text-subtle',
                    )}
                  >
                    {count}
                  </span>
                </button>
              )
            })}

          {untagged > 0 || filters.tag === '__untagged__' ? (
            <button
              type="button"
              onClick={() => onToggleTag('__untagged__')}
              className={cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors',
                filters.tag === '__untagged__'
                  ? 'bg-primary font-medium text-primary-foreground'
                  : 'bg-secondary/65 text-subtle hover:bg-secondary hover:text-foreground',
              )}
            >
              <span>未归类</span>
              <span
                className={cn(
                  'font-mono text-[11px] tabular-nums',
                  filters.tag === '__untagged__'
                    ? 'text-primary-foreground/90'
                    : 'text-subtle',
                )}
              >
                {untagged}
              </span>
            </button>
          ) : null}
        </div>

        {/* Desktop Right Controls: Sort + Grid/List Segmented Switch */}
        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          {dirty ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-8.5 items-center gap-1 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <RotateCcw className="size-3" />
              <span>重置</span>
            </button>
          ) : null}

          <Select value={sort} onValueChange={(v) => onSort(v as SortKey)}>
            <SelectTrigger
              className="h-9 w-auto min-w-[118px] rounded-full border-border bg-card text-xs"
              aria-label="排序"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="agndex-dashboard">
              {SORT_OPTIONS.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex h-9 items-center rounded-full border border-border bg-secondary p-0.5">
            <button
              type="button"
              onClick={() => onView('grid')}
              aria-label="画廊网格视图"
              title="画廊网格视图"
              className={cn(
                'flex size-7.5 items-center justify-center rounded-full transition-colors',
                view === 'grid'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onView('list')}
              aria-label="横向列表视图"
              title="横向列表视图"
              className={cn(
                'flex size-7.5 items-center justify-center rounded-full transition-colors',
                view === 'list'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Rows3 className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
