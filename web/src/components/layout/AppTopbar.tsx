import { useEffect, useMemo, useRef } from 'react'
import {
  Download,
  ExternalLink,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Tag as TagIcon,
  User,
  X,
} from 'lucide-react'

import { XBoardLogo } from '@/components/agndex/logo'
import { useTheme } from '@/components/agndex/theme-provider'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { PageKey, Stats } from '@/lib/types'
import { cn } from '@/lib/utils'

const NAV_ITEMS: { key: PageKey; label: string; icon: typeof LayoutGrid }[] = [
  { key: 'board', label: '看板', icon: LayoutGrid },
  { key: 'tags', label: '标签', icon: TagIcon },
  { key: 'jobs', label: '任务', icon: Download },
  { key: 'settings', label: '设置', icon: Settings },
]

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:ring-offset-2 focus-visible:ring-offset-background'

export function AppTopbar({
  page,
  onNavigate,
  stats,
  pendingJobs,
  q,
  onQ,
  onAdd,
  onRefresh,
  refreshing,
  onLogout,
}: {
  page: PageKey
  onNavigate: (page: PageKey) => void
  stats: Stats | null
  pendingJobs: number
  q: string
  onQ: (q: string) => void
  onAdd: () => void
  onRefresh: () => void
  refreshing: boolean
  onLogout: () => void
}) {
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const searchRef = useRef<HTMLInputElement>(null)

  const shortcutLabel = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Ctrl K'
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } })
        .userAgentData?.platform ||
      navigator.platform ||
      navigator.userAgent
    return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl K'
  }, [])

  // Cmd/Ctrl+K focuses the first visible board search input (desktop or mobile/tablet).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (page !== 'board') onNavigate('board')
        requestAnimationFrame(() => {
          const candidates = Array.from(
            document.querySelectorAll<HTMLInputElement>('[data-board-search]'),
          )
          const visible = candidates.find((el) => el.offsetParent !== null)
          ;(visible ?? searchRef.current)?.focus()
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [page, onNavigate])

  const countFor = (key: PageKey): number | null => {
    if (key === 'board' && stats) return stats.posts ?? 0
    if (key === 'tags' && stats) return stats.tags ?? 0
    if (key === 'jobs' && pendingJobs > 0) return pendingJobs
    return null
  }

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border/80 bg-white/88 backdrop-blur-md dark:bg-[#0d0d0f]/85">
      <div className="mx-auto flex h-[56px] w-full items-center justify-between gap-3 px-4 sm:px-6 lg:grid lg:h-[62px] lg:grid-cols-[1fr_minmax(320px,460px)_1fr] lg:px-8">
        {/* Left: Brand Lockup + Desktop Horizontal Nav Tabs */}
        <div className="flex min-w-0 items-center gap-6">
          <button
            type="button"
            onClick={() => onNavigate('board')}
            className={cn(
              'group flex shrink-0 items-center gap-2 rounded-lg text-left text-foreground',
              FOCUS_RING,
            )}
            aria-label="返回看板"
          >
            <XBoardLogo className="size-5 shrink-0" />
            <span className="text-[17px] font-semibold leading-none tracking-[-0.025em]">
              XBoard
            </span>
          </button>

          <nav aria-label="主导航" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = page === item.key
              const count = countFor(item.key)
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-[13.5px] transition-colors',
                    FOCUS_RING,
                    active
                      ? 'bg-secondary font-semibold text-foreground'
                      : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                  )}
                >
                  <span>{item.label}</span>
                  {count !== null ? (
                    <span
                      className={cn(
                        'font-mono text-[11px] tabular-nums',
                        item.key === 'jobs'
                          ? 'rounded-full bg-primary px-1.5 py-0.5 font-medium text-primary-foreground'
                          : 'text-subtle',
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Center: Search Capsule (only shown on Board so typing never jumps pages unexpectedly) */}
        {page === 'board' ? (
          <div className="relative hidden lg:block">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchRef}
              data-board-search
              type="text"
              value={q}
              onChange={(e) => onQ(e.target.value)}
              placeholder="搜索推文、作者或标签…"
              aria-label={`搜索推文、作者或标签（${shortcutLabel}）`}
              className="h-10 w-full rounded-full border border-transparent bg-secondary pl-10 pr-16 text-[13.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border focus:border-foreground/50 focus:bg-card focus:ring-[3px] focus:ring-ring/12 dark:focus:ring-ring/20"
            />
            {q ? (
              <button
                type="button"
                onClick={() => onQ('')}
                aria-label="清空搜索"
                className={cn(
                  'absolute right-3 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground',
                  FOCUS_RING,
                )}
              >
                <X className="size-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10.5px] text-subtle">
                {shortcutLabel}
              </kbd>
            )}
          </div>
        ) : (
          <div className="hidden lg:block" aria-hidden="true" />
        )}

        {/* Right: Primary Add CTA + Theme + Account/Mobile Nav */}
        <div className="flex shrink-0 items-center justify-end gap-2">
          <button
            type="button"
            onClick={onAdd}
            aria-label="添加推文"
            className={cn(
              'inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:px-4',
              FOCUS_RING,
            )}
          >
            <Plus className="size-4" strokeWidth={2.2} />
            <span className="hidden sm:inline">添加推文</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            title={isDark ? '切换到浅色模式' : '切换到深色模式'}
            className={cn(
              'hidden size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground sm:flex',
              FOCUS_RING,
            )}
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          {/* Desktop Account / Utility Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="菜单与账户"
                className={cn(
                  'flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground',
                  FOCUS_RING,
                )}
              >
                <Menu className="size-4 md:hidden" />
                <User className="hidden size-4 md:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="agndex-dashboard w-48">
              {/* Mobile Navigation Items */}
              <div className="md:hidden">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  const count = countFor(item.key)
                  return (
                    <DropdownMenuItem
                      key={item.key}
                      onClick={() => onNavigate(item.key)}
                      className={cn(page === item.key && 'bg-secondary font-medium')}
                    >
                      <Icon className="size-4" />
                      <span>{item.label}</span>
                      {count !== null ? (
                        <span className="ml-auto font-mono text-xs text-muted-foreground">
                          {count}
                        </span>
                      ) : null}
                    </DropdownMenuItem>
                  )
                })}
                <DropdownMenuSeparator />
              </div>

              <DropdownMenuItem onClick={onRefresh} disabled={refreshing}>
                <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />
                <span>刷新数据</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="sm:hidden"
              >
                {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
                <span>{isDark ? '浅色模式' : '深色模式'}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.open('/', '_blank', 'noreferrer')}>
                <ExternalLink className="size-4" />
                <span>打开公开看板</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onLogout}>
                <LogOut className="size-4" />
                <span>退出登录</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
