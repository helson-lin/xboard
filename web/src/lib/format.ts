/** Small display formatters shared across the board UI. */

import type { CSSProperties } from 'react'

import type { SortKey } from './types'

export const DEFAULT_SORT: SortKey = 'added'

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'added', label: '最近入库' },
  { value: 'new', label: '发布时间 ↓' },
  { value: 'old', label: '发布时间 ↑' },
  { value: 'size', label: '体积 ↓' },
  { value: 'duration', label: '时长 ↓' },
]

export function isVideoMedia(
  item?: { kind?: string | null; mime?: string | null } | null,
): boolean {
  if (!item) return false
  return (
    item.kind === 'video' ||
    (item.kind === 'gif' && Boolean(item.mime?.startsWith('video/')))
  )
}

const TWEET_URL_RE =
  /^https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[^/?#]+\/status(?:es)?\/\d+(?:[/?#].*)?$/i

export function isValidTweetUrl(raw: string): boolean {
  const s = raw.trim()
  if (!s) return false
  if (/^\d+$/.test(s)) return true
  return TWEET_URL_RE.test(s)
}

export function shortJobUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const m = /^\/([^/]+)\/status(?:es)?\/(\d+)/.exec(parsed.pathname)
    if (m && /(?:^|\.)(?:x|twitter)\.com$/i.test(parsed.hostname)) {
      const handle = m[1] === 'i' ? 'x.com' : `@${m[1]}`
      return `${handle} / status/${m[2]}`
    }
    return `${parsed.host}${parsed.pathname}${parsed.search}`.replace(/\/$/, '')
  } catch {
    return url
  }
}

export function humanizeError(raw?: string | null): {
  summary: string
  detail: string
} {
  const detail = (raw ?? '').trim()
  if (!detail) return { summary: '下载失败，请重试', detail: '' }
  if (/unsupported url/i.test(detail)) {
    return { summary: '暂不支持该链接来源', detail }
  }
  if (/private|protected|login|cookie|nsfw|age[- ]restricted/i.test(detail)) {
    return { summary: '内容受限，可能需要配置 X 登录 Cookie', detail }
  }
  if (/timeout|timed out|connection|network|urlopen|ssl/i.test(detail)) {
    return { summary: '网络超时或连接失败，请重试', detail }
  }
  if (/404|deleted|not found|suspended|no status found/i.test(detail)) {
    return { summary: '推文已删除或不可访问', detail }
  }
  const firstLine = detail.split(/\r?\n/)[0].trim()
  const summary =
    firstLine.length > 90 ? `${firstLine.slice(0, 88)}…` : firstLine
  return { summary, detail }
}

/** Feed a tag's raw hex to the `.tag-ink` utility, which clamps its lightness
 *  until the label clears WCAG AA in either theme. */
export function tagInk(hex: string): CSSProperties {
  return { '--tag-hue': hex } as CSSProperties
}

export function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i += 1
  }
  const digits = value >= 100 || i === 0 ? 0 : 1
  return `${value.toFixed(digits)} ${units[i]}`
}

export function formatCount(n?: number | null): string {
  if (n === null || n === undefined) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return ''
  const total = Math.round(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  if (m >= 60) {
    const h = Math.floor(m / 60)
    return `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

/** Render an X-style timestamp: "2022/01/13". */
export function formatDate(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const y = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${y}/${mo}/${da}`
}

/** Smart card date: "MM/DD" within current year, "YYYY/MM/DD" across years. */
export function formatSmartDate(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  if (d.getFullYear() === new Date().getFullYear()) {
    return `${mo}/${da}`
  }
  return `${d.getFullYear()}/${mo}/${da}`
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${formatDate(iso)} ${hh}:${mm}`
}

/** Relative time in Chinese, used for "最近入库" style labels. */
export function timeAgo(iso?: string | null): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const diff = Date.now() - t
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d} 天前`
  return formatDate(iso)
}

/** Pick a readable foreground colour for a tag chip of the given hex colour. */
export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim())
  if (!m) return `rgba(148, 163, 184, ${alpha})`
  const r = parseInt(m[1], 16)
  const g = parseInt(m[2], 16)
  const b = parseInt(m[3], 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}