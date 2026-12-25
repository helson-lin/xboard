import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { api } from '@/lib/api'
import { DEFAULT_SORT } from '@/lib/format'
import type { Author, Filters, Job, Post, SortKey, Stats, Tag } from '@/lib/types'

const PAGE_SIZE = 60

function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(t)
  }, [value, delay])
  return debounced
}

const EMPTY_FILTERS: Filters = {
  tag: null,
  kind: null,
  q: '',
  author: null,
  sort: DEFAULT_SORT,
}

/**
 * Owns all board state: the filtered post list, facet counts, download jobs and
 * server stats. Polls the backend while jobs are still in flight so cards
 * appear as soon as yt-dlp finishes.
 */
export function useBoard() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [posts, setPosts] = useState<Post[]>([])
  const [total, setTotal] = useState(0)
  const [tags, setTags] = useState<Tag[]>([])
  const [untagged, setUntagged] = useState(0)
  const [authors, setAuthors] = useState<Author[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [jobsLoading, setJobsLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const offsetRef = useRef(0)
  const postsLengthRef = useRef(0)
  const busyMoreRef = useRef(false)

  const debouncedQ = useDebounced(filters.q, 300)
  const activeFilters = useMemo<Filters>(
    () => ({ ...filters, q: debouncedQ }),
    [filters, debouncedQ],
  )

  const loadPosts = useCallback(async (preserveLoaded = false) => {
    try {
      const limit = preserveLoaded
        ? Math.min(300, Math.max(PAGE_SIZE, postsLengthRef.current))
        : PAGE_SIZE
      const page = await api.listPosts(activeFilters, limit, 0)
      setPosts(page.items)
      setTotal(page.total)
      postsLengthRef.current = page.items.length
      offsetRef.current = page.items.length
      setHasMore(page.items.length < page.total)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [activeFilters])

  const loadMore = useCallback(async () => {
    if (busyMoreRef.current || loading || !hasMore) return
    busyMoreRef.current = true
    setLoadingMore(true)
    try {
      const page = await api.listPosts(activeFilters, PAGE_SIZE, offsetRef.current)
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        const next = [...prev, ...page.items.filter((p) => !seen.has(p.id))]
        postsLengthRef.current = next.length
        return next
      })
      offsetRef.current += page.items.length
      setTotal(page.total)
      setHasMore(offsetRef.current < page.total)
    } catch {
      /* ignore transient load-more failures */
    } finally {
      setLoadingMore(false)
      busyMoreRef.current = false
    }
  }, [activeFilters, loading, hasMore])

  const loadFacets = useCallback(async () => {
    const [t, a, s] = await Promise.allSettled([api.tags(), api.authors(), api.stats()])
    if (t.status === 'fulfilled') {
      setTags(t.value.items)
      setUntagged(t.value.untagged ?? 0)
    }
    if (a.status === 'fulfilled') setAuthors(a.value.items)
    if (s.status === 'fulfilled') setStats(s.value)
  }, [])

  const loadJobs = useCallback(async () => {
    setJobsLoading(true)
    try {
      const r = await api.listJobs(40)
      setJobs(r.items)
    } catch {
      /* job panel is best-effort */
    } finally {
      setJobsLoading(false)
    }
  }, [])

  const refresh = useCallback(async () => {
    await Promise.all([loadPosts(true), loadFacets(), loadJobs()])
  }, [loadPosts, loadFacets, loadJobs])

  // Post list follows the active filters.
  useEffect(() => {
    setLoading(true)
    offsetRef.current = 0
    postsLengthRef.current = 0
    void loadPosts(false)
  }, [loadPosts])

  // Facets and jobs poll; poll harder while downloads are running, pause in background tabs.
  const pending = stats?.pending_jobs ?? 0
  const busy = pending > 0 || jobs.some((j) => j.status === 'queued' || j.status === 'running')
  const lastBusy = useRef(false)

  useEffect(() => {
    void loadFacets()
    void loadJobs()
  }, [loadFacets, loadJobs])

  useEffect(() => {
    const period = busy ? 2500 : 15000
    const tick = () => {
      if (document.hidden) return
      void loadJobs()
      if (busy) void loadPosts(true)
      else void loadFacets()
    }
    const id = window.setInterval(tick, period)
    const onVisibility = () => {
      if (!document.hidden) {
        void loadJobs()
        void loadFacets()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [busy, loadJobs, loadPosts, loadFacets])

  // The moment the last job drains, do one full refresh so finished posts show.
  useEffect(() => {
    if (lastBusy.current && !busy) void refresh()
    lastBusy.current = busy
  }, [busy, refresh])

  const patchFilters = useCallback((patch: Partial<Filters>) => {
    setFilters((prev) => ({ ...prev, ...patch }))
  }, [])

  const toggleTag = useCallback((name: string) => {
    setFilters((prev) => ({ ...prev, tag: prev.tag === name ? null : name }))
  }, [])

  const setSort = useCallback((sort: SortKey) => {
    setFilters((prev) => ({ ...prev, sort }))
  }, [])

  const resetFilters = useCallback(() => setFilters(EMPTY_FILTERS), [])

  const addPosts = useCallback(
    async (urls: string[], autoTag?: boolean) => {
      const r = await api.download(urls, autoTag)
      await Promise.all([loadJobs(), loadFacets()])
      return r
    },
    [loadJobs, loadFacets],
  )

  const removePost = useCallback(
    async (id: string) => {
      await api.deletePost(id, true)
      setPosts((prev) => {
        const next = prev.filter((p) => p.id !== id)
        postsLengthRef.current = next.length
        return next
      })
      setTotal((prev) => Math.max(0, prev - 1))
      await Promise.all([loadFacets(), loadJobs()])
    },
    [loadFacets, loadJobs],
  )

  const updatePost = useCallback(async (id: string, patch: { note?: string; tags?: string[] }) => {
    const updated = await api.updatePost(id, patch)
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, ...updated } : p)))
    if (patch.tags) await loadFacets()
    return updated
  }, [loadFacets])

  const retagPost = useCallback(async (id: string) => {
    const r = await api.retagPost(id)
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, tags: r.tags } : p)))
    await loadFacets()
    return r.tags
  }, [loadFacets])

  const retagAll = useCallback(async () => {
    const r = await api.retagAll()
    await Promise.all([loadPosts(true), loadFacets()])
    return r
  }, [loadPosts, loadFacets])

  const retryJob = useCallback(
    async (id: string) => {
      await api.retryJob(id)
      await loadJobs()
    },
    [loadJobs],
  )

  const tagCounts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const t of tags) m[t.name] = t.count
    return m
  }, [tags])

  const tagColorMap = useMemo(() => {
    const m = new Map<string, string | undefined>()
    for (const t of tags) m.set(t.name, t.color ?? undefined)
    return m
  }, [tags])

  const tagColor = useCallback(
    (name: string) => tagColorMap.get(name),
    [tagColorMap],
  )

  return {
    filters,
    activeFilters,
    posts,
    total,
    tags,
    untagged,
    tagCounts,
    tagColor,
    authors,
    stats,
    jobs,
    jobsLoading,
    loading,
    loadingMore,
    hasMore,
    error,
    busy,
    pending,
    patchFilters,
    toggleTag,
    setSort,
    resetFilters,
    refresh,
    loadMore,
    loadJobs,
    addPosts,
    removePost,
    updatePost,
    retagPost,
    retagAll,
    retryJob,
  }
}

export type Board = ReturnType<typeof useBoard>
