import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Play,
  QrCode,
  RefreshCw,
  Save,
  Shield,
  Square,
  Terminal,
} from 'lucide-react'
import QRCode from 'qrcode'

import { CollapsibleSettingsCard } from '@/components/settings/CollapsibleSettingsCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import type { TunnelConfig, TunnelProvider, TunnelStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      /* fallback */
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

function formatUptime(sec: number): string {
  if (sec < 60) return `${sec}s`
  const m = Math.floor(sec / 60)
  if (m < 60) return `${m}m ${sec % 60}s`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/i.test(url)
}

export function TunnelSettingsCard({
  pluginToken,
  publicRequireAuth,
  onTogglePublicRequireAuth,
  open,
  onToggle,
}: {
  pluginToken: string
  publicRequireAuth: boolean
  onTogglePublicRequireAuth: (checked: boolean) => void
  open: boolean
  onToggle: () => void
}) {
  const toast = useToast()
  const [tunnel, setTunnel] = useState<TunnelStatus | null>(null)
  const [draft, setDraft] = useState<TunnelConfig | null>(null)
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)
  const [installingProvider, setInstallingProvider] =
    useState<TunnelProvider | null>(null)
  const [logsOpen, setLogsOpen] = useState(false)
  const [urlCopied, setUrlCopied] = useState(false)
  const [pairCopied, setPairCopied] = useState(false)

  // Pairing options
  const [includeLan, setIncludeLan] = useState(true)
  const [includeRemote, setIncludeRemote] = useState(true)
  const [includeToken, setIncludeToken] = useState(true)
  const [qrDataUrl, setQrDataUrl] = useState('')

  const syncFromStatus = useCallback((st: TunnelStatus, resetDraft: boolean) => {
    setTunnel(st)
    if (resetDraft) {
      setDraft(st.config)
      setDirty(false)
    }
  }, [])

  const fetchStatus = useCallback(
    async (resetDraft = false) => {
      try {
        const st = await api.tunnelStatus()
        syncFromStatus(st, resetDraft)
      } catch {
        /* ignore transient fetch failure */
      } finally {
        setLoading(false)
      }
    },
    [syncFromStatus],
  )

  useEffect(() => {
    void fetchStatus(true)
  }, [fetchStatus])

  const isRunningOrStarting =
    tunnel?.status === 'running' || tunnel?.status === 'starting'

  // Auto-poll every 2.2s while starting or running
  useEffect(() => {
    if (!isRunningOrStarting) return
    const timer = window.setInterval(() => {
      void fetchStatus(false)
    }, 2200)
    return () => window.clearInterval(timer)
  }, [isRunningOrStarting, fetchStatus])

  const patchDraft = <K extends keyof TunnelConfig>(
    key: K,
    value: TunnelConfig[K],
  ) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev))
    setDirty(true)
  }

  const handleSaveConfig = async () => {
    if (!draft) return
    setActionBusy(true)
    try {
      const st = await api.saveTunnelConfig(draft)
      syncFromStatus(st, true)
      toast.success('穿透配置已保存')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存穿透配置失败')
    } finally {
      setActionBusy(false)
    }
  }

  const handleStart = async () => {
    if (!draft) return
    setActionBusy(true)
    try {
      const st = await api.startTunnel(draft)
      syncFromStatus(st, true)
      setLogsOpen(true)
      toast.success('穿透服务启动中…')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '启动穿透失败')
    } finally {
      setActionBusy(false)
    }
  }

  const handleStop = async () => {
    setActionBusy(true)
    try {
      const st = await api.stopTunnel()
      syncFromStatus(st, false)
      toast.success('穿透服务已停止')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '停止穿透失败')
    } finally {
      setActionBusy(false)
    }
  }

  const handleInstallBinary = async (provider: TunnelProvider) => {
    setInstallingProvider(provider)
    try {
      const res = await api.installTunnelBinary(provider)
      syncFromStatus(res.status, false)
      toast.success(`已安装 ${provider}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `安装 ${provider} 失败`)
    } finally {
      setInstallingProvider(null)
    }
  }

  const activeProvider: TunnelProvider = draft?.provider ?? 'cloudflared'
  const binaryInfo = tunnel?.binaries?.[activeProvider]
  const publicUrl = tunnel?.public_url || ''

  const lanUrl = useMemo(() => {
    if (tunnel?.lan_urls?.length) return tunnel.lan_urls[0]
    if (typeof window !== 'undefined' && !isLocalhostUrl(window.location.origin)) {
      return window.location.origin
    }
    return `http://127.0.0.1:${draft?.local_port ?? 8765}`
  }, [tunnel?.lan_urls, draft?.local_port])

  const pairingUrl = useMemo(() => {
    const primary = includeLan
      ? lanUrl
      : includeRemote && publicUrl
        ? publicUrl
        : lanUrl
    const remote =
      includeLan && includeRemote && publicUrl && publicUrl !== primary
        ? publicUrl
        : ''
    const params = new URLSearchParams()
    params.set('name', 'XBoard')
    if (primary) params.set('url', primary)
    if (remote) params.set('remote', remote)
    if (includeToken && pluginToken) params.set('token', pluginToken)
    return `xboard://connect?${params.toString()}`
  }, [includeLan, includeRemote, includeToken, lanUrl, publicUrl, pluginToken])

  useEffect(() => {
    let alive = true
    QRCode.toDataURL(pairingUrl, {
      width: 176,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0D0D0F', light: '#FFFFFF' },
    })
      .then((data) => {
        if (alive) setQrDataUrl(data)
      })
      .catch(() => {
        if (alive) setQrDataUrl('')
      })
    return () => {
      alive = false
    }
  }, [pairingUrl])

  const statusBadge = useMemo(() => {
    const s = tunnel?.status ?? 'stopped'
    if (s === 'running') {
      return {
        label: `运行中${tunnel?.uptime_sec ? ` · ${formatUptime(tunnel.uptime_sec)}` : ''}`,
        dot: 'bg-emerald-500',
        variant: 'secondary' as const,
      }
    }
    if (s === 'starting') {
      return {
        label: '正在连接…',
        dot: 'bg-sky-500 animate-pulse',
        variant: 'secondary' as const,
      }
    }
    if (s === 'error') {
      return {
        label: '连接异常',
        dot: 'bg-destructive',
        variant: 'destructive' as const,
      }
    }
    return {
      label: '未启动',
      dot: 'bg-muted-foreground/50',
      variant: 'outline' as const,
    }
  }, [tunnel?.status, tunnel?.uptime_sec])

  const handleCopyPublicUrl = async () => {
    if (!publicUrl) return
    const ok = await copyText(publicUrl)
    if (ok) {
      setUrlCopied(true)
      toast.success('已复制外网穿透地址')
      window.setTimeout(() => setUrlCopied(false), 1800)
    }
  }

  const handleCopyPairingUrl = async () => {
    const ok = await copyText(pairingUrl)
    if (ok) {
      setPairCopied(true)
      toast.success('已复制移动端配对链接，可在 App 添加服务器页一键导入')
      window.setTimeout(() => setPairCopied(false), 1800)
    }
  }

  return (
    <CollapsibleSettingsCard
      id="tunnel"
      title="内网穿透与移动端配对"
      description="内置 Cloudflare Tunnel 与 FRP（frpc）客户端，一键获得外网访问地址并配对移动端双线路自动切换"
      icon={<Globe className="size-4" />}
      open={open}
      onToggle={onToggle}
      summary={
        <Badge variant={statusBadge.variant} className="gap-1.5 font-normal">
          <span className={cn('size-1.5 rounded-full', statusBadge.dot)} />
          {statusBadge.label}
        </Badge>
      }
      headerActions={
        isRunningOrStarting ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5"
            disabled={actionBusy}
            onClick={() => void handleStop()}
          >
            <Square className="size-3 fill-current" />
            停止
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5"
            disabled={loading || actionBusy || !binaryInfo?.installed}
            onClick={() => void handleStart()}
          >
            <Play className="size-3 fill-current" />
            启动穿透
          </Button>
        )
      }
    >
      {loading || !draft ? (
          <p className="text-xs text-muted-foreground">正在加载穿透状态…</p>
        ) : (
          <>
            {/* Active public URL highlight */}
            {publicUrl ? (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      外网穿透地址
                    </p>
                    {tunnel?.status === 'starting' ? (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        等待边缘节点注册完成…
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate font-mono text-xs text-foreground">
                    {publicUrl}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5"
                    onClick={() => void handleCopyPublicUrl()}
                  >
                    {urlCopied ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {urlCopied ? '已复制' : '复制'}
                  </Button>
                  <Button
                    asChild
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5"
                  >
                    <a href={publicUrl} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3.5" />
                      打开
                    </a>
                  </Button>
                </div>
              </div>
            ) : null}

            {tunnel?.error ? (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {tunnel.error}
              </div>
            ) : null}

            {/* Provider Switch */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-border bg-secondary/40 p-0.5">
                {(
                  [
                    { key: 'cloudflared', label: 'Cloudflare Tunnel' },
                    { key: 'frpc', label: 'FRP (frpc)' },
                  ] as const
                ).map((item) => {
                  const active = activeProvider === item.key
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => patchDraft('provider', item.key)}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                        active
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>

              {/* Binary detection & one-click installer */}
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={binaryInfo?.installed ? 'secondary' : 'outline'}
                  className="font-mono text-[11px] font-normal"
                >
                  {binaryInfo?.installed
                    ? `${activeProvider} 已就绪`
                    : `未检测到 ${activeProvider}`}
                </Badge>
                {!binaryInfo?.installed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs"
                    disabled={
                      installingProvider !== null || Boolean(binaryInfo?.installing)
                    }
                    onClick={() => void handleInstallBinary(activeProvider)}
                  >
                    {installingProvider === activeProvider ||
                    binaryInfo?.installing ? (
                      <RefreshCw className="size-3 animate-spin" />
                    ) : (
                      <Download className="size-3" />
                    )}
                    {installingProvider === activeProvider
                      ? '正在下载安装…'
                      : `一键安装 ${activeProvider}`}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Cloudflare Tunnel Form */}
            {activeProvider === 'cloudflared' ? (
              <div className="space-y-3 rounded-lg border border-border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-border bg-secondary/30 p-0.5">
                    {(
                      [
                        { key: 'quick', label: '临时免账号（Quick）' },
                        { key: 'named', label: '固定域名（Token）' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => patchDraft('cf_mode', m.key)}
                        className={cn(
                          'rounded px-2.5 py-1 text-xs font-medium transition-colors',
                          draft.cf_mode === m.key
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">传输协议</span>
                    <div className="inline-flex rounded-md border border-border bg-secondary/30 p-0.5">
                      {(['http2', 'auto', 'quic'] as const).map((proto) => (
                        <button
                          key={proto}
                          type="button"
                          onClick={() => patchDraft('cf_protocol', proto)}
                          className={cn(
                            'rounded px-2 py-0.5 font-mono text-[11px] transition-colors',
                            draft.cf_protocol === proto
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {proto}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {draft.cf_mode === 'quick' ? (
                  <p className="text-xs text-muted-foreground">
                    无需 Cloudflare 账号，启动后自动分配临时{' '}
                    <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[11px]">
                      *.trycloudflare.com
                    </code>{' '}
                    HTTPS 公网地址（推荐保持 <code className="font-mono">http2</code> 协议，国内网络更稳）。
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cf-token" className="text-xs">
                        Tunnel Token
                      </Label>
                      <Input
                        id="cf-token"
                        type="password"
                        value={draft.cf_token}
                        onChange={(e) => patchDraft('cf_token', e.target.value)}
                        placeholder={
                          draft.has_cf_token
                            ? '已保存（留空或保持 *** 不变）'
                            : 'eyJhIjoi...'
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cf-public-url" className="text-xs">
                        自定义公网域名（用于生成配对码）
                      </Label>
                      <Input
                        id="cf-public-url"
                        value={draft.cf_public_url}
                        onChange={(e) =>
                          patchDraft('cf_public_url', e.target.value)
                        }
                        placeholder="https://xboard.example.com"
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* FRP (frpc) Form */
              <div className="space-y-3 rounded-lg border border-border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-border bg-secondary/30 p-0.5">
                    {(
                      [
                        { key: 'form', label: '表单配置' },
                        { key: 'toml', label: '自定义 frpc.toml' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => patchDraft('frp_mode', m.key)}
                        className={cn(
                          'rounded px-2.5 py-1 text-xs font-medium transition-colors',
                          draft.frp_mode === m.key
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    将本机 <code className="font-mono">127.0.0.1:{draft.local_port}</code> 映射到你的 VPS
                  </span>
                </div>

                {draft.frp_mode === 'form' ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="frp-addr" className="text-xs">
                        服务端地址（serverAddr）
                      </Label>
                      <Input
                        id="frp-addr"
                        value={draft.frp_server_addr}
                        onChange={(e) =>
                          patchDraft('frp_server_addr', e.target.value)
                        }
                        placeholder="vps.example.com 或公网 IP"
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="frp-port" className="text-xs">
                        服务端端口（serverPort）
                      </Label>
                      <Input
                        id="frp-port"
                        type="number"
                        min={1}
                        max={65535}
                        value={String(draft.frp_server_port)}
                        onChange={(e) =>
                          patchDraft(
                            'frp_server_port',
                            Number(e.target.value) || 7000,
                          )
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="frp-token" className="text-xs">
                        认证 Token（auth.token，可选）
                      </Label>
                      <Input
                        id="frp-token"
                        type="password"
                        value={draft.frp_auth_token}
                        onChange={(e) =>
                          patchDraft('frp_auth_token', e.target.value)
                        }
                        placeholder={draft.has_frp_token ? '已保存' : 'frps auth.token'}
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">代理类型</Label>
                      <div className="flex h-9 items-center gap-1 rounded-md border border-input bg-background p-1">
                        {(['http', 'https', 'tcp'] as const).map((pt) => (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => patchDraft('frp_proxy_type', pt)}
                            className={cn(
                              'flex-1 rounded py-1 font-mono text-xs font-medium uppercase transition-colors',
                              draft.frp_proxy_type === pt
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground',
                            )}
                          >
                            {pt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {draft.frp_proxy_type === 'tcp' ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="frp-rport" className="text-xs">
                          远程映射端口（remotePort）
                        </Label>
                        <Input
                          id="frp-rport"
                          type="number"
                          min={1}
                          max={65535}
                          value={
                            draft.frp_remote_port
                              ? String(draft.frp_remote_port)
                              : ''
                          }
                          onChange={(e) =>
                            patchDraft(
                              'frp_remote_port',
                              Number(e.target.value) || 0,
                            )
                          }
                          placeholder="例如 18765"
                          className="font-mono text-xs"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Label htmlFor="frp-domain" className="text-xs">
                          绑定域名（customDomains）
                        </Label>
                        <Input
                          id="frp-domain"
                          value={draft.frp_custom_domain}
                          onChange={(e) =>
                            patchDraft('frp_custom_domain', e.target.value)
                          }
                          placeholder="xboard.example.com"
                          className="font-mono text-xs"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="frp-public-url" className="text-xs">
                        外网访问地址（可选，反代 HTTPS 时填写）
                      </Label>
                      <Input
                        id="frp-public-url"
                        value={draft.frp_public_url}
                        onChange={(e) =>
                          patchDraft('frp_public_url', e.target.value)
                        }
                        placeholder="留空则按域名或端口自动推导"
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="frp-toml" className="text-xs">
                        frpc.toml 配置内容
                      </Label>
                      <Textarea
                        id="frp-toml"
                        rows={7}
                        value={draft.frp_raw_toml}
                        onChange={(e) =>
                          patchDraft('frp_raw_toml', e.target.value)
                        }
                        placeholder={'serverAddr = "vps.example.com"\nserverPort = 7000\n\n[[proxies]]\nname = "xboard"\ntype = "http"\nlocalPort = 8765\ncustomDomains = ["xboard.example.com"]'}
                        className="font-mono text-xs leading-5"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="frp-toml-url" className="text-xs">
                        外网访问地址（用于生成移动端配对码）
                      </Label>
                      <Input
                        id="frp-toml-url"
                        value={draft.frp_public_url}
                        onChange={(e) =>
                          patchDraft('frp_public_url', e.target.value)
                        }
                        placeholder="https://xboard.example.com"
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Auto-start + Save + Logs toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Switch
                  id="tunnel-autostart"
                  aria-label="随 XBoard 服务启动自动开启穿透"
                  checked={draft.auto_start}
                  onCheckedChange={(v) => patchDraft('auto_start', v)}
                />
                <Label htmlFor="tunnel-autostart" className="text-xs font-normal">
                  随 XBoard 服务启动自动开启穿透
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 text-xs text-muted-foreground"
                  onClick={() => setLogsOpen((v) => !v)}
                >
                  <Terminal className="size-3.5" />
                  日志 ({tunnel?.logs?.length ?? 0})
                  {logsOpen ? (
                    <ChevronUp className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={dirty ? 'default' : 'outline'}
                  className="h-8 gap-1.5"
                  disabled={!dirty || actionBusy}
                  onClick={() => void handleSaveConfig()}
                >
                  <Save className="size-3.5" />
                  保存穿透配置
                </Button>
              </div>
            </div>

            {logsOpen ? (
              <div className="max-h-44 overflow-auto rounded-lg border border-border bg-secondary/40 p-2.5 font-mono text-[11px] leading-5 text-muted-foreground">
                {tunnel?.logs?.length ? (
                  tunnel.logs.map((line, i) => (
                    <div key={`${i}-${line.slice(0, 16)}`} className="break-all">
                      {line}
                    </div>
                  ))
                ) : (
                  <div>暂无穿透运行日志</div>
                )}
              </div>
            ) : null}

            <Separator />

            {/* Public Gallery Privacy Switch */}
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="flex items-start gap-2.5">
                <Shield className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="space-y-0.5">
                  <Label htmlFor="set-public-auth" className="text-sm">
                    公开画廊需鉴权（公网穿透建议开启）
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    开启后匿名访问画廊和媒体需登录或携带 API Token；移动端填入 Token 后自动生效
                  </p>
                </div>
              </div>
              <Switch
                id="set-public-auth"
                aria-label="公开画廊需鉴权"
                checked={publicRequireAuth}
                onCheckedChange={onTogglePublicRequireAuth}
              />
            </div>

            <Separator />

            {/* Mobile Pairing QR & Link */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <QrCode className="size-4 text-muted-foreground" />
                <span className="text-sm font-medium">移动端一键配对</span>
                <span className="text-xs text-muted-foreground">
                  支持局域网优先、外出自动切穿透双线路
                </span>
              </div>

              <div className="flex flex-col gap-4 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center">
                <div className="flex shrink-0 items-center justify-center self-center rounded-xl border border-border bg-white p-2">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="XBoard 移动端配对二维码"
                      className="size-36"
                    />
                  ) : (
                    <div className="flex size-36 items-center justify-center text-xs text-muted-foreground">
                      生成中…
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeLan}
                        onChange={(e) => setIncludeLan(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>局域网地址</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeRemote}
                        disabled={!publicUrl}
                        onChange={(e) => setIncludeRemote(e.target.checked)}
                        className="accent-primary"
                      />
                      <span className={!publicUrl ? 'text-muted-foreground' : undefined}>
                        外网穿透地址{!publicUrl ? '（未启动）' : ''}
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeToken}
                        disabled={!pluginToken}
                        onChange={(e) => setIncludeToken(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>携带 API Token</span>
                    </label>
                  </div>

                  <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
                    {includeLan ? (
                      <div className="truncate">局域网: {lanUrl}</div>
                    ) : null}
                    {includeRemote && publicUrl ? (
                      <div className="truncate">穿透: {publicUrl}</div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1.5"
                      onClick={() => void handleCopyPairingUrl()}
                    >
                      {pairCopied ? (
                        <Check className="size-3.5" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      {pairCopied ? '已复制配对链接' : '复制配对链接'}
                    </Button>
                    <span className="text-[11px] text-muted-foreground">
                      在手机端「添加 / 编辑服务器」点击「粘贴配对链接」即可自动填入全部地址与 Token
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
    </CollapsibleSettingsCard>
  )
}
