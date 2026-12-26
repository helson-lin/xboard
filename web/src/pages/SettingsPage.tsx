import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'

import { CollapsibleSettingsCard } from '@/components/settings/CollapsibleSettingsCard'
import { TunnelSettingsCard } from '@/components/settings/TunnelSettingsCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import type { Settings } from '@/lib/types'
import { cn } from '@/lib/utils'

type SectionKey = 'download' | 'autoTag' | 'tunnel' | 'plugin'

const OPEN_SECTIONS_STORAGE_KEY = 'xboard_settings_open_sections_v1'
const DEFAULT_OPEN_SECTIONS: Record<SectionKey, boolean> = {
  download: true,
  autoTag: false,
  tunnel: true,
  plugin: false,
}

function loadOpenSections(): Record<SectionKey, boolean> {
  try {
    const raw = window.localStorage.getItem(OPEN_SECTIONS_STORAGE_KEY)
    if (!raw) return DEFAULT_OPEN_SECTIONS
    const parsed = JSON.parse(raw) as Partial<Record<SectionKey, boolean>>
    return {
      download:
        typeof parsed.download === 'boolean'
          ? parsed.download
          : DEFAULT_OPEN_SECTIONS.download,
      autoTag:
        typeof parsed.autoTag === 'boolean'
          ? parsed.autoTag
          : DEFAULT_OPEN_SECTIONS.autoTag,
      tunnel:
        typeof parsed.tunnel === 'boolean'
          ? parsed.tunnel
          : DEFAULT_OPEN_SECTIONS.tunnel,
      plugin:
        typeof parsed.plugin === 'boolean'
          ? parsed.plugin
          : DEFAULT_OPEN_SECTIONS.plugin,
    }
  } catch {
    return DEFAULT_OPEN_SECTIONS
  }
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      /* fall through to legacy textarea copy */
    }
  }
  try {
    const el = document.createElement('textarea')
    el.value = text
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

export function SettingsPage({
  settings,
  onSave,
  busy,
}: {
  settings: Settings | null
  onSave: (patch: Record<string, unknown>) => Promise<void> | void
  busy: boolean
}) {
  const toast = useToast()
  const [concurrency, setConcurrency] = useState('2')
  const [maxHeight, setMaxHeight] = useState('0')
  const [autoTag, setAutoTag] = useState(false)
  const [publicRequireAuth, setPublicRequireAuth] = useState(false)
  const [rules, setRules] = useState('')
  const [savedRules, setSavedRules] = useState('')
  const [rulesDirty, setRulesDirty] = useState(false)
  const [rulesError, setRulesError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [pluginToken, setPluginToken] = useState('')
  const [tokenVisible, setTokenVisible] = useState(false)
  const [tokenLoading, setTokenLoading] = useState(true)
  const [tokenRotating, setTokenRotating] = useState(false)
  const [confirmRotate, setConfirmRotate] = useState(false)
  const [tokenCopied, setTokenCopied] = useState(false)
  const [openSections, setOpenSections] =
    useState<Record<SectionKey, boolean>>(loadOpenSections)

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try {
        window.localStorage.setItem(
          OPEN_SECTIONS_STORAGE_KEY,
          JSON.stringify(next),
        )
      } catch {
        /* ignore storage error */
      }
      return next
    })
  }

  const allExpanded = Object.values(openSections).every(Boolean)

  const toggleAllSections = () => {
    const target = !allExpanded
    const next: Record<SectionKey, boolean> = {
      download: target,
      autoTag: target,
      tunnel: target,
      plugin: target,
    }
    setOpenSections(next)
    try {
      window.localStorage.setItem(
        OPEN_SECTIONS_STORAGE_KEY,
        JSON.stringify(next),
      )
    } catch {
      /* ignore storage error */
    }
  }

  useEffect(() => {
    if (!settings) return
    setConcurrency(String(settings.concurrent_downloads ?? settings.concurrency ?? 2))
    setMaxHeight(String(settings.max_height ?? 0))
    setAutoTag(Boolean(settings.auto_tag))
    setPublicRequireAuth(Boolean(settings.public_require_auth))
  }, [settings])

  useEffect(() => {
    let alive = true
    api
      .rules()
      .then((res) => {
        if (!alive) return
        const pretty = JSON.stringify(res, null, 2)
        setRules(pretty)
        setSavedRules(pretty)
        setRulesDirty(false)
        setRulesError(null)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    setTokenLoading(true)
    api
      .apiToken()
      .then(({ token }) => {
        if (alive) setPluginToken(token)
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setTokenLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const settingsDirty = useMemo(() => {
    if (!settings) return false
    const origConc = String(settings.concurrent_downloads ?? settings.concurrency ?? 2)
    const origHeight = String(settings.max_height ?? 0)
    const origAutoTag = Boolean(settings.auto_tag)
    const origPublicAuth = Boolean(settings.public_require_auth)
    return (
      concurrency !== origConc ||
      maxHeight !== origHeight ||
      autoTag !== origAutoTag ||
      publicRequireAuth !== origPublicAuth
    )
  }, [settings, concurrency, maxHeight, autoTag, publicRequireAuth])

  const isDirty = settingsDirty || rulesDirty

  const copyPluginToken = async () => {
    if (!pluginToken) return
    const ok = await copyTextWithFallback(pluginToken)
    if (ok) {
      setTokenCopied(true)
      toast.success('已复制插件 API Token')
      window.setTimeout(() => setTokenCopied(false), 1800)
    } else {
      toast.error('复制失败，请手动选中 Token 复制')
    }
  }

  const rotatePluginToken = async () => {
    setTokenRotating(true)
    try {
      const { token } = await api.rotateApiToken()
      setPluginToken(token)
      setTokenVisible(true)
      setTokenCopied(false)
      setConfirmRotate(false)
      toast.success('已生成新的 API Token，旧 Token 已失效')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '重新生成 Token 失败')
    } finally {
      setTokenRotating(false)
    }
  }

  const formatRulesJson = () => {
    try {
      const parsed = JSON.parse(rules)
      setRules(JSON.stringify(parsed, null, 2))
      setRulesError(null)
    } catch {
      setRulesError('归类规则不是有效的 JSON 格式，无法格式化')
    }
  }

  const resetChanges = () => {
    if (settings) {
      setConcurrency(String(settings.concurrent_downloads ?? settings.concurrency ?? 2))
      setMaxHeight(String(settings.max_height ?? 0))
      setAutoTag(Boolean(settings.auto_tag))
      setPublicRequireAuth(Boolean(settings.public_require_auth))
    }
    setRules(savedRules)
    setRulesDirty(false)
    setRulesError(null)
    setSaveError(null)
  }

  const handleSave = async () => {
    setRulesError(null)
    setSaveError(null)
    if (rulesDirty) {
      let parsed: unknown
      try {
        parsed = JSON.parse(rules)
      } catch {
        setRulesError('归类规则不是有效的 JSON 格式')
        setOpenSections((prev) => ({ ...prev, autoTag: true }))
        return
      }
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        !('categories' in parsed)
      ) {
        setRulesError('规则 JSON 必须是一个包含 categories 的对象')
        setOpenSections((prev) => ({ ...prev, autoTag: true }))
        return
      }
      try {
        await api.saveRules(parsed)
        const pretty = JSON.stringify(parsed, null, 2)
        setRules(pretty)
        setSavedRules(pretty)
        setRulesDirty(false)
      } catch (err) {
        const msg = err instanceof Error ? err.message : '保存规则失败'
        setRulesError(msg)
        toast.error(msg)
        return
      }
    }
    const parsedConcurrency = Number(concurrency)
    const parsedMaxHeight = Number(maxHeight)
    try {
      await onSave({
        concurrent_downloads: Number.isFinite(parsedConcurrency)
          ? Math.max(1, Math.min(8, Math.trunc(parsedConcurrency)))
          : 1,
        max_height: Number.isFinite(parsedMaxHeight)
          ? Math.max(0, Math.trunc(parsedMaxHeight))
          : 0,
        auto_tag: autoTag,
        public_require_auth: publicRequireAuth,
      })
      toast.success('设置已保存')
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存设置失败，请重试'
      setSaveError(msg)
      toast.error(msg)
    }
  }

  const cookiesPresent = settings?.cookies_present
  const categoryCount = useMemo(() => {
    try {
      const parsed = JSON.parse(rules) as { categories?: Record<string, unknown> }
      return parsed?.categories ? Object.keys(parsed.categories).length : 0
    } catch {
      return 0
    }
  }, [rules])

  return (
    <div className="grid w-full gap-4 pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">设置</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            管理下载并发、自动归类规则、内网穿透与浏览器插件认证
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={toggleAllSections}
          >
            {allExpanded ? (
              <ChevronsDownUp className="size-3.5" />
            ) : (
              <ChevronsUpDown className="size-3.5" />
            )}
            {allExpanded ? '全部收起' : '全部展开'}
          </Button>
          {isDirty ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5"
              disabled={busy}
              onClick={resetChanges}
            >
              <RotateCcw className="size-3.5" />
              重置
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={isDirty ? 'default' : 'secondary'}
            className={cn(
              'h-9 gap-1.5',
              !isDirty && 'border border-border text-muted-foreground',
            )}
            disabled={!isDirty || busy}
            onClick={() => void handleSave()}
          >
            <Save className="size-3.5" />
            {busy ? '保存中…' : '保存设置'}
          </Button>
        </div>
      </div>

      <CollapsibleSettingsCard
        id="download"
        title="下载"
        description="yt-dlp 抓取分辨率、并发与 X 登录 Cookie 配置"
        icon={<SlidersHorizontal className="size-4" />}
        open={openSections.download}
        onToggle={() => toggleSection('download')}
        summary={
          <>
            <Badge variant="secondary" className="font-mono text-[11px] font-normal">
              并发 {concurrency}
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px] font-normal">
              {Number(maxHeight) > 0 ? `${maxHeight}p` : '原始画质'}
            </Badge>
            <Badge variant={cookiesPresent ? 'secondary' : 'outline'} className="font-normal">
              Cookie {cookiesPresent ? '已配置' : '未配置'}
            </Badge>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="set-conc">并发下载数</Label>
            <Input
              id="set-conc"
              type="number"
              min={1}
              max={8}
              value={concurrency}
              onChange={(e) => setConcurrency(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">范围 1–8，默认 2</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="set-h">最大高度</Label>
            <Input
              id="set-h"
              type="number"
              min={0}
              value={maxHeight}
              onChange={(e) => setMaxHeight(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              单位像素 px，0 = 保持原始分辨率
            </p>
          </div>
        </div>

        <Separator />

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <Label className="text-sm">X 登录 Cookie</Label>
            <Badge variant={cookiesPresent ? 'secondary' : 'outline'}>
              {cookiesPresent ? '已配置' : '未配置'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            将 Netscape 格式 Cookie 放入 <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[11px]">config/cookies.txt</code>，用于抓取需要登录的内容
          </p>
        </div>
      </CollapsibleSettingsCard>

      <CollapsibleSettingsCard
        id="autoTag"
        title="自动归类"
        description="下载完成后按关键词规则自动为推文生成标签"
        icon={<Sparkles className="size-4" />}
        open={openSections.autoTag}
        onToggle={() => toggleSection('autoTag')}
        summary={
          <>
            <Badge variant={autoTag ? 'secondary' : 'outline'} className="font-normal">
              {autoTag ? '已开启' : '已关闭'}
            </Badge>
            {categoryCount > 0 ? (
              <Badge variant="outline" className="font-mono text-[11px] font-normal">
                {categoryCount} 个分类
              </Badge>
            ) : null}
          </>
        }
      >
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div className="space-y-0.5">
            <Label htmlFor="set-autotag" className="text-sm">
              启用自动归类
            </Label>
            <p className="text-xs text-muted-foreground">
              新推文入库后立即按规则打标签
            </p>
          </div>
          <Switch
            id="set-autotag"
            aria-label="启用自动归类"
            checked={autoTag}
            onCheckedChange={setAutoTag}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="set-rules">归类规则（JSON）</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={formatRulesJson}
            >
              格式化 JSON
            </Button>
          </div>
          <Textarea
            id="set-rules"
            rows={12}
            value={rules}
            onChange={(e) => {
              setRules(e.target.value)
              setRulesDirty(e.target.value !== savedRules)
              setRulesError(null)
            }}
            placeholder='{"version": 1, "categories": {"AI": {"color": "#8b5cf6", "keywords": ["llm"]}}}'
            className="field-sizing-fixed min-h-[280px] max-h-[520px] resize-y font-mono text-xs leading-6"
          />
          {rulesError ? (
            <p role="alert" className="text-xs text-destructive">
              {rulesError}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Sparkles className="size-3.5 shrink-0" />
              JSON 格式的分类与关键词规则（需包含 categories 字段）
            </p>
          )}
        </div>
      </CollapsibleSettingsCard>

      <TunnelSettingsCard
        pluginToken={pluginToken}
        publicRequireAuth={publicRequireAuth}
        onTogglePublicRequireAuth={setPublicRequireAuth}
        open={openSections.tunnel}
        onToggle={() => toggleSection('tunnel')}
      />

      <CollapsibleSettingsCard
        id="plugin"
        title="浏览器插件"
        description="从 X 页面一键提交推文链接，使用独立 API Token 认证"
        icon={<KeyRound className="size-4" />}
        open={openSections.plugin}
        onToggle={() => toggleSection('plugin')}
        summary={
          <Badge variant={pluginToken ? 'secondary' : 'outline'} className="font-normal">
            {tokenLoading ? '加载中…' : pluginToken ? 'Token 已就绪' : '未加载'}
          </Badge>
        }
      >
        <div className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium">XBoard Saver</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              支持 Chrome 与 Edge，下载 ZIP 后解压并加载已解压的扩展程序
            </p>
          </div>
          <Button asChild variant="outline" className="h-9 shrink-0 gap-1.5">
            <a href={api.pluginDownloadUrl()} download>
              <Download />
              下载插件
            </a>
          </Button>
        </div>

        <Separator />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="plugin-api-token">插件 API Token</Label>
            <span className="text-xs text-muted-foreground">
              请勿分享给不可信的人
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
            <Input
              id="plugin-api-token"
              type={tokenVisible ? 'text' : 'password'}
              value={tokenLoading ? '正在加载…' : pluginToken}
              readOnly
              className="min-w-0 flex-1 font-mono text-xs"
            />
            <div className="flex shrink-0 gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setTokenVisible((visible) => !visible)}
                disabled={tokenLoading || !pluginToken}
                aria-label={tokenVisible ? '隐藏 Token' : '显示 Token'}
                title={tokenVisible ? '隐藏 Token' : '显示 Token'}
              >
                {tokenVisible ? <EyeOff /> : <Eye />}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-1.5"
                onClick={() => void copyPluginToken()}
                disabled={tokenLoading || !pluginToken}
              >
                {tokenCopied ? <Check /> : <Copy />}
                {tokenCopied ? '已复制' : '复制'}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-1.5"
                onClick={() => setConfirmRotate(true)}
                disabled={tokenLoading || tokenRotating}
              >
                <RefreshCw className={tokenRotating ? 'animate-spin' : undefined} />
                重新生成
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            插件服务器地址填写当前 XBoard 站点地址；重新生成会使旧 Token 立即失效。
          </p>
        </div>
      </CollapsibleSettingsCard>

      {/* Sticky unsaved banner — only appears when changes or errors exist */}
      {isDirty || saveError ? (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-md">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span
              className={cn(
                'size-2 shrink-0 rounded-full',
                saveError ? 'bg-destructive' : 'bg-primary',
              )}
            />
            <span
              className={cn(
                'truncate',
                saveError ? 'text-destructive' : 'text-foreground',
              )}
            >
              {saveError ?? '有未保存的更改'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isDirty ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 gap-1.5"
                disabled={busy}
                onClick={resetChanges}
              >
                <RotateCcw className="size-3.5" />
                重置
              </Button>
            ) : null}
            <Button
              size="sm"
              className="h-9 gap-1.5"
              disabled={!isDirty || busy}
              onClick={() => void handleSave()}
            >
              <Save className="size-3.5" />
              {busy ? '保存中…' : '保存设置'}
            </Button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmRotate}
        onOpenChange={setConfirmRotate}
        title="重新生成插件 API Token？"
        description="重新生成后，已安装浏览器插件和脚本中的旧 Token 将立即失效，需要重新配置。"
        confirmLabel="确定重新生成"
        variant="destructive"
        busy={tokenRotating}
        onConfirm={rotatePluginToken}
      />
    </div>
  )
}
