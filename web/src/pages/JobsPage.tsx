import { useMemo, useState } from 'react'
import { Eye, RefreshCw } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { humanizeError, shortJobUrl, timeAgo } from '@/lib/format'
import type { Job } from '@/lib/types'
import { cn } from '@/lib/utils'

type StatusFilter = 'all' | 'active' | 'failed' | 'done'

function statusVariant(
  status: string,
): 'default' | 'secondary' | 'destructiveSoft' | 'outline' {
  if (status === 'done') return 'secondary'
  if (status === 'failed') return 'destructiveSoft'
  if (status === 'running') return 'outline'
  return 'outline'
}

const STATUS_LABEL: Record<string, string> = {
  queued: '排队中',
  running: '下载中',
  done: '已完成',
  failed: '失败',
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === 'done'
      ? 'bg-[#16a34a] dark:bg-[#4ade80]'
      : status === 'failed'
        ? 'bg-[#dc2626] dark:bg-[#f87171]'
        : status === 'running'
          ? 'bg-[#0071e3] dark:bg-[#38bdf8]'
          : 'bg-[#86868b]'
  return <span className={cn('size-1.5 shrink-0 rounded-full', color)} aria-hidden="true" />
}

function JobProgress({ job }: { job: Job }) {
  const pct = Math.max(0, Math.min(100, Math.round((job.progress ?? 0) * 100)))
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">{job.stage ?? '处理中'}</span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums">{pct}%</span>
      </div>
      <div className="h-[3px] w-full overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-150"
          style={{ width: `${Math.max(4, pct)}%` }}
        />
      </div>
    </div>
  )
}

export function JobsPage({
  jobs,
  onRetry,
  onRefresh,
  onOpenPost,
  busy,
  loading,
}: {
  jobs: Job[]
  onRetry: (id: string) => Promise<void> | void
  onRefresh: () => void
  onOpenPost?: (postId: string) => void
  busy: boolean
  loading: boolean
}) {
  const [filter, setFilter] = useState<StatusFilter>('all')

  const counts = useMemo(() => {
    let active = 0
    let failed = 0
    let done = 0
    for (const j of jobs) {
      if (j.status === 'queued' || j.status === 'running') active += 1
      else if (j.status === 'failed') failed += 1
      else if (j.status === 'done') done += 1
    }
    return { all: jobs.length, active, failed, done }
  }, [jobs])

  const filteredJobs = useMemo(() => {
    if (filter === 'all') return jobs
    if (filter === 'active') {
      return jobs.filter((j) => j.status === 'queued' || j.status === 'running')
    }
    return jobs.filter((j) => j.status === filter)
  }, [jobs, filter])

  const filterTabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'active', label: '进行中', count: counts.active },
    { key: 'failed', label: '失败', count: counts.failed },
    { key: 'done', label: '已完成', count: counts.done },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold tracking-tight">下载任务</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            共 {counts.all} 个任务，{counts.active} 个进行中
            {counts.failed > 0 ? ` · ${counts.failed} 个失败` : ''}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-1.5"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw className={loading ? 'animate-spin' : undefined} />
          刷新
        </Button>
      </div>

      {/* Quick status filter pills */}
      <div
        role="tablist"
        aria-label="任务状态筛选"
        className="inline-flex h-9 items-center rounded-full border border-border bg-secondary p-0.5"
      >
        {filterTabs.map((t) => {
          const active = filter === t.key
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(t.key)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors',
                active
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{t.label}</span>
              <span className="font-mono text-[11px] tabular-nums text-subtle">
                {t.count}
              </span>
            </button>
          )
        })}
      </div>

      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          {filteredJobs.length === 0 ? (
            <div className="flex h-28 items-center justify-center text-sm text-muted-foreground">
              {jobs.length === 0 ? '暂无任务' : '当前筛选下暂无任务'}
            </div>
          ) : (
            <>
              {/* Mobile Stacked Task Cards (< md) */}
              <div className="divide-y divide-border md:hidden">
                {filteredJobs.map((job) => {
                  const active = job.status === 'queued' || job.status === 'running'
                  const err = job.error ? humanizeError(job.error) : null
                  const ts = job.finished_at ?? job.updated_at ?? job.created_at
                  return (
                    <div key={job.id} className="space-y-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={statusVariant(job.status)} className="gap-1.5">
                          <StatusDot status={job.status} />
                          {STATUS_LABEL[job.status] ?? job.status}
                        </Badge>
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {ts ? timeAgo(ts) : '—'}
                        </span>
                      </div>

                      <a
                        href={job.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate font-mono text-xs text-foreground hover:underline"
                        title={job.url}
                      >
                        {shortJobUrl(job.url)}
                      </a>

                      {active ? <JobProgress job={job} /> : null}

                      {err ? (
                        <div className="space-y-1.5 pt-0.5">
                          <div className="flex items-start justify-between gap-3">
                            <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#a91d22] dark:text-[#ff948e]">
                              {err.summary}
                            </p>
                            {job.status === 'failed' ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-9 min-w-16 shrink-0 text-xs"
                                onClick={() => onRetry(job.id)}
                                disabled={busy}
                              >
                                重试
                              </Button>
                            ) : null}
                          </div>
                          {err.detail !== err.summary ? (
                            <details className="text-[11px] text-muted-foreground">
                              <summary className="cursor-pointer select-none">
                                查看原始日志
                              </summary>
                              <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-md bg-secondary p-2 font-mono text-[10.5px]">
                                {err.detail}
                              </pre>
                            </details>
                          ) : null}
                        </div>
                      ) : job.status === 'done' && job.post_id && onOpenPost ? (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="truncate text-xs text-muted-foreground">
                            {job.message ?? job.stage ?? '已完成'}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-9 shrink-0 gap-1 text-xs"
                            onClick={() => onOpenPost(job.post_id!)}
                          >
                            <Eye className="size-3.5" />
                            查看
                          </Button>
                        </div>
                      ) : job.status === 'failed' ? (
                        <div className="flex justify-end pt-0.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-9 min-w-16 text-xs"
                            onClick={() => onRetry(job.id)}
                            disabled={busy}
                          >
                            重试
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">状态</TableHead>
                      <TableHead>链接</TableHead>
                      <TableHead className="w-64">阶段 / 错误</TableHead>
                      <TableHead className="w-24 text-right">时间</TableHead>
                      <TableHead className="w-24 text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredJobs.map((job) => {
                      const active = job.status === 'queued' || job.status === 'running'
                      const err = job.error ? humanizeError(job.error) : null
                      const ts = job.finished_at ?? job.updated_at ?? job.created_at
                      return (
                        <TableRow key={job.id}>
                          <TableCell className="py-2.5">
                            <Badge variant={statusVariant(job.status)} className="gap-1.5">
                              <StatusDot status={job.status} />
                              {STATUS_LABEL[job.status] ?? job.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-0 py-2.5">
                            <a
                              href={job.url}
                              target="_blank"
                              rel="noreferrer"
                              className="block truncate font-mono text-xs text-muted-foreground hover:text-foreground hover:underline"
                              title={job.url}
                            >
                              {shortJobUrl(job.url)}
                            </a>
                          </TableCell>
                          <TableCell className="max-w-0 py-2.5">
                            {active ? (
                              <JobProgress job={job} />
                            ) : err ? (
                              <span
                                className="block truncate text-xs text-[#a91d22] dark:text-[#ff948e]"
                                title={err.detail}
                              >
                                {err.summary}
                              </span>
                            ) : (
                              <span className="block truncate text-xs text-muted-foreground">
                                {job.message ?? job.stage ?? '—'}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="py-2.5 text-right font-mono text-xs tabular-nums text-muted-foreground">
                            {ts ? timeAgo(ts) : '—'}
                          </TableCell>
                          <TableCell className="py-2.5 text-right">
                            {job.status === 'failed' ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs"
                                onClick={() => onRetry(job.id)}
                                disabled={busy}
                              >
                                重试
                              </Button>
                            ) : job.status === 'done' && job.post_id && onOpenPost ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 gap-1 text-xs"
                                onClick={() => onOpenPost(job.post_id!)}
                              >
                                <Eye className="size-3.5" />
                                查看
                              </Button>
                            ) : (
                              <span className="text-xs text-subtle">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
