import { useState } from 'react'
import { Pencil } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Post, Tag } from '@/lib/types'

export function PostTagEditor({
  post,
  tags,
  onSave,
  compact = false,
}: {
  post: Post
  tags: Tag[]
  onSave: (post: Post, tags: string[]) => Promise<void>
  compact?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const add = () => {
    const value = name.trim()
    if (value) setSelected((prev) => [...new Set([...prev, value])])
    setName('')
  }

  const openEditor = () => {
    setSelected(post.tags ?? [])
    setError('')
    setName('')
    setEditing(true)
  }

  if (!editing) {
    if (compact) {
      return (
        <button
          type="button"
          onClick={openEditor}
          className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
        >
          <Pencil className="size-3" />
          编辑标签
        </button>
      )
    }
    return (
      <Button size="sm" variant="outline" onClick={openEditor}>
        修改标签
      </Button>
    )
  }

  return (
    <div
      className="mt-2 w-full space-y-3 rounded-lg border border-border bg-card p-3"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <p className="text-sm font-medium">修改标签</p>
      <p className="text-xs text-muted-foreground">
        点击标签选择或移除，也可以输入新标签。清空后保存即为未归类。
      </p>
      <div className="custom-scrollbar flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
        {[...new Set([...tags.map((tag) => tag.name), ...selected])].map((tag) => (
          <Button
            key={tag}
            size="sm"
            variant={selected.includes(tag) ? 'default' : 'outline'}
            aria-pressed={selected.includes(tag)}
            disabled={saving}
            onClick={() =>
              setSelected((prev) =>
                prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
              )
            }
          >
            {tag}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          aria-label="新标签名称"
          placeholder="输入新标签"
          value={name}
          disabled={saving}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <Button variant="outline" disabled={saving || !name.trim()} onClick={add}>
          添加
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => setEditing(false)}
        >
          取消
        </Button>
        <Button
          size="sm"
          disabled={saving}
          onClick={async () => {
            setSaving(true)
            setError('')
            try {
              await onSave(post, [
                ...new Set([...selected, ...[name.trim()].filter(Boolean)]),
              ])
              setEditing(false)
            } catch (e) {
              setError(e instanceof Error ? e.message : '保存失败，请重试')
            } finally {
              setSaving(false)
            }
          }}
        >
          {saving ? '保存中…' : '保存标签'}
        </Button>
      </div>
    </div>
  )
}
