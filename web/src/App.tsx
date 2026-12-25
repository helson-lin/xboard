import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { AddPostsDialog } from '@/components/board/AddPostsDialog'
import { PostLightbox } from '@/components/board/PostLightbox'
import { TagFilterBar } from '@/components/board/TagFilterBar'
import { LoginForm } from '@/components/auth/LoginForm'
import { AppTopbar } from '@/components/layout/AppTopbar'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ToastProvider, useToast } from '@/components/ui/toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useBoard } from '@/hooks/useBoard'
import { BoardPage } from '@/pages/BoardPage'
import { JobsPage } from '@/pages/JobsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TagsPage } from '@/pages/TagsPage'
import { api, setUnauthorizedHandler } from '@/lib/api'
import type { PageKey, Post, Settings, SortKey, Tag } from '@/lib/types'

type AuthState = 'loading' | 'authed' | 'anon'

export default function App() {
  const [authState, setAuthState] = useState<AuthState>('loading')

  useEffect(() => {
    setUnauthorizedHandler(() => setAuthState('anon'))
    api
      .me()
      .then(() => setAuthState('authed'))
      .catch(() => setAuthState('anon'))
    return () => setUnauthorizedHandler(null)
  }, [])

  return (
    <ToastProvider>
      {authState === 'loading' ? (
        <div className="agndex-dashboard flex h-svh w-full items-center justify-center gap-2 bg-background text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          加载中…
        </div>
      ) : authState === 'anon' ? (
        <LoginForm onSuccess={() => setAuthState('authed')} />
      ) : (
        <Dashboard
          onLogout={() => {
            void api.logout().catch(() => undefined)
            setAuthState('anon')
          }}
        />
      )}
    </ToastProvider>
  )
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const toast = useToast()
  const board = useBoard()
  const {
    posts,
    stats,
    tags,
    untagged,
    tagCounts,
    filters,
    tagColor,
    jobs,
    jobsLoading,
    loading,
    loadingMore,
    hasMore,
    busy,
    error,
    pending,
    patchFilters,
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
  } = board

  const [page, setPage] = useState<PageKey>('board')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [selected, setSelected] = useState<Post | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [autoTag, setAutoTag] = useState(true)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [confirmDeletePost, setConfirmDeletePost] = useState<Post | null>(null)
  const [confirmDeleteTag, setConfirmDeleteTag] = useState<Tag | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Hydrate initial settings (so AddPostsDialog reflects persisted auto_tag default).
  useEffect(() => {
    void api
      .settings()
      .then((s) => {
        setSettings(s)
        setAutoTag(s.auto_tag !== false)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (page !== 'settings') return
    void api
      .settings()
      .then(setSettings)
      .catch(() => undefined)
  }, [page])

  useEffect(() => {
    if (page !== 'jobs') return
    void loadJobs()
  }, [page, loadJobs])

  const selectedIndex = useMemo(
    () => (selected ? posts.findIndex((p) => p.id === selected.id) : -1),
    [posts, selected],
  )

  const openPost = (post: Post) => {
    toast.dismissAll()
    setSelected(post)
    setDetailOpen(true)
  }

  const openPostById = async (postId: string) => {
    const existing = posts.find((p) => p.id === postId)
    if (existing) {
      openPost(existing)
      return
    }
    try {
      const fetched = await api.getPost(postId)
      openPost(fetched)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '无法打开该推文')
    }
  }

  const closeDetail = (open: boolean) => {
    setDetailOpen(open)
    if (!open) setSelected(null)
  }

  const handleConfirmDeletePost = async () => {
    if (!confirmDeletePost) return
    setDeleting(true)
    try {
      await removePost(confirmDeletePost.id)
      if (selected?.id === confirmDeletePost.id) closeDetail(false)
      toast.success('已删除推文及本地媒体')
      setConfirmDeletePost(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除推文失败')
    } finally {
      setDeleting(false)
    }
  }

  const handleConfirmDeleteTag = async () => {
    if (!confirmDeleteTag || confirmDeleteTag.id === null) {
      setConfirmDeleteTag(null)
      return
    }
    setDeleting(true)
    try {
      await api.deleteTag(confirmDeleteTag.id)
      await refresh()
      toast.success(`已删除标签「${confirmDeleteTag.name}」`)
      setConfirmDeleteTag(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除标签失败')
    } finally {
      setDeleting(false)
    }
  }

  const handlePickTag = (name: string) => {
    patchFilters({ tag: name })
    setPage('board')
  }

  const handleRetryPost = async (post: Post) => {
    try {
      const res = await addPosts([post.url], autoTag)
      if (res.queued > 0) {
        toast.success('已加入重新下载队列')
      } else {
        toast.error('该链接无法重新入队')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '重试失败')
    }
  }

  const handleRetagAll = async () => {
    try {
      const res = await retagAll()
      toast.success(`已重新归类 ${res.retagged} 条推文`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '批量重新归类失败')
    }
  }

  const handleRefresh = async () => {
    try {
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '刷新失败')
    }
  }

  const lightboxPosts =
    selected && selectedIndex === -1 ? [selected] : posts
  const lightboxIndex =
    selected && selectedIndex === -1 ? 0 : selectedIndex

  return (
    <TooltipProvider delayDuration={200}>
      <div className="agndex-dashboard flex min-h-svh w-full flex-col bg-background text-foreground">
        <AppTopbar
          page={page}
          onNavigate={setPage}
          stats={stats}
          pendingJobs={pending}
          q={filters.q}
          onQ={(q) => patchFilters({ q })}
          onAdd={() => setAddOpen(true)}
          onRefresh={() => void handleRefresh()}
          refreshing={page === 'jobs' ? jobsLoading : loading}
          onLogout={onLogout}
        />

        {page === 'board' ? (
          <TagFilterBar
            tags={tags}
            untagged={untagged}
            filters={filters}
            tagCounts={tagCounts}
            sort={filters.sort as SortKey}
            view={view}
            onQ={(q) => patchFilters({ q })}
            onToggleTag={(name) =>
              patchFilters({ tag: filters.tag === name ? null : name })
            }
            onKind={(kind) => patchFilters({ kind })}
            onSort={setSort}
            onView={setView}
            onReset={resetFilters}
            onRetagAll={() => void handleRetagAll()}
            busy={busy}
            loading={loading}
          />
        ) : null}

        <main className="w-full flex-1 px-4 pt-2 pb-10 sm:px-6 lg:px-8">
          {page === 'board' ? (
            <BoardPage
              posts={posts}
              loading={loading}
              loadingMore={loadingMore}
              hasMore={hasMore}
              error={error}
              view={view}
              onOpen={openPost}
              onDelete={(post) => setConfirmDeletePost(post)}
              tagColor={tagColor}
              onAdd={() => setAddOpen(true)}
              onLoadMore={() => void loadMore()}
            />
          ) : null}

          {page === 'tags' ? (
            <div className="mx-auto max-w-5xl pt-4">
              <TagsPage
                tags={tags}
                untagged={untagged}
                busy={busy || deleting}
                onPick={handlePickTag}
                onOpenSettings={() => setPage('settings')}
                onCreate={async (name, color) => {
                  await api.createTag(name, color)
                  await refresh()
                  toast.success(`已创建标签「${name}」`)
                }}
                onRename={async (from, to, color) => {
                  await api.renameTag(from, to, color)
                  await refresh()
                  toast.success(`已更新标签「${to}」`)
                }}
                onDelete={(tag) => {
                  if (tag.id === null) {
                    toast.info('规则预设标签请在设置中修改')
                    return
                  }
                  setConfirmDeleteTag(tag)
                }}
              />
            </div>
          ) : null}

          {page === 'jobs' ? (
            <div className="mx-auto max-w-5xl pt-4">
              <JobsPage
                jobs={jobs}
                busy={busy}
                loading={jobsLoading}
                onOpenPost={(postId) => void openPostById(postId)}
                onRetry={async (id) => {
                  try {
                    await retryJob(id)
                    toast.success('已重新加入下载队列')
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : '重试失败')
                  }
                }}
                onRefresh={() => void loadJobs()}
              />
            </div>
          ) : null}

          {page === 'settings' ? (
            <div className="mx-auto max-w-4xl pt-4">
              <SettingsPage
                settings={settings}
                busy={savingSettings}
                onSave={async (patch) => {
                  setSavingSettings(true)
                  try {
                    const next = await api.saveSettings(
                      patch as unknown as Settings,
                    )
                    setSettings(next)
                    if (typeof next.auto_tag === 'boolean') {
                      setAutoTag(next.auto_tag)
                    }
                  } finally {
                    setSavingSettings(false)
                  }
                }}
              />
            </div>
          ) : null}
        </main>

        <AddPostsDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          busy={busy}
          autoTag={autoTag}
          onAutoTag={setAutoTag}
          onSubmit={async (urls, submitAutoTag) => {
            try {
              const res = await addPosts(urls, submitAutoTag)
              if (res.rejected?.length) {
                toast.info(
                  `已加入 ${res.queued} 个任务，跳过 ${res.rejected.length} 条无效链接`,
                )
              } else {
                toast.success(`已加入 ${res.queued} 个下载任务`)
              }
              setPage('jobs')
            } catch (err) {
              toast.error(err instanceof Error ? err.message : '提交任务失败')
              throw err
            }
          }}
        />

        <PostLightbox
          posts={lightboxPosts}
          index={lightboxIndex}
          open={detailOpen}
          onClose={() => closeDetail(false)}
          onNavigate={(i) => {
            const p = lightboxPosts[i]
            if (p) setSelected(p)
          }}
          onDelete={(post) => setConfirmDeletePost(post)}
          onRetryPost={(post) => void handleRetryPost(post)}
          onRetag={async (post) => {
            try {
              const nextTags = await retagPost(post.id)
              setSelected((prev) =>
                prev && prev.id === post.id ? { ...prev, tags: nextTags } : prev,
              )
              toast.success(`已重新归类（${nextTags.length} 个标签）`)
            } catch (err) {
              toast.error(err instanceof Error ? err.message : '重新归类失败')
            }
          }}
          tags={tags}
          onSaveTags={async (post, nextTags) => {
            const updated = await updatePost(post.id, { tags: nextTags })
            setSelected((prev) =>
              prev && prev.id === post.id ? { ...prev, ...updated } : prev,
            )
            toast.success('标签已保存')
          }}
          onSaveNote={async (post, note) => {
            try {
              const updated = await updatePost(post.id, { note })
              setSelected((prev) =>
                prev && prev.id === post.id ? { ...prev, ...updated } : prev,
              )
              toast.success('备注已保存')
            } catch (err) {
              toast.error(err instanceof Error ? err.message : '保存备注失败')
            }
          }}
          tagColor={tagColor}
          busy={busy}
        />

        <ConfirmDialog
          open={!!confirmDeletePost}
          onOpenChange={(open) => {
            if (!open && !deleting) setConfirmDeletePost(null)
          }}
          title="删除这条推文？"
          description="推文记录及本地媒体文件将被永久删除，无法恢复。"
          confirmLabel="确定删除"
          variant="destructive"
          busy={deleting}
          onConfirm={handleConfirmDeletePost}
        />

        <ConfirmDialog
          open={!!confirmDeleteTag}
          onOpenChange={(open) => {
            if (!open && !deleting) setConfirmDeleteTag(null)
          }}
          title={`删除标签「${confirmDeleteTag?.name ?? ''}」？`}
          description="仅移除该标签及其推文关联，不会删除推文内容。"
          confirmLabel="确定删除"
          variant="destructive"
          busy={deleting}
          onConfirm={handleConfirmDeleteTag}
        />
      </div>
    </TooltipProvider>
  )
}
