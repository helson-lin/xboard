import type { MediaItem, Post, SortKey } from './types';

export const SYSTEM_TAGS = new Set([
  '英文',
  '中文',
  '日文',
  '图片',
  '视频',
  '短视频',
  '长视频',
  '纯文字',
  '1080P',
  '4K',
  '2K',
  '720P',
]);

export const DEFAULT_SORT: SortKey = 'added';

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'added', label: '入库' },
  { value: 'new', label: '最新' },
  { value: 'old', label: '最早' },
  { value: 'size', label: '体积' },
  { value: 'duration', label: '时长' },
];

export function isVideoMedia(
  item?: { kind?: string | null; mime?: string | null } | null,
): boolean {
  if (!item) return false;
  return (
    item.kind === 'video' ||
    (item.kind === 'gif' && Boolean(item.mime?.startsWith('video/')))
  );
}

export function sortMedia(post: Post): MediaItem[] {
  return post.media?.length
    ? [...post.media].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    : [...(post.videos ?? []), ...(post.images ?? [])];
}

const TWEET_URL_RE =
  /^https?:\/\/(?:(?:www|mobile)\.)?(?:twitter\.com|x\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/[^/?#\s]+\/status(?:es)?\/\d+(?:[/?#][^\s]*)?$/i;

const TWEET_URL_GLOBAL_RE =
  /https?:\/\/(?:(?:www|mobile)\.)?(?:twitter\.com|x\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/([^/?#\s]+)\/status(?:es)?\/(\d+)(?:[/?#][^\s]*)?/gi;

export function isValidTweetUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (/^\d{10,25}$/.test(s)) return true;
  return TWEET_URL_RE.test(s);
}

/**
 * Extract normalized https://x.com/<handle>/status/<id> URLs from raw text,
 * share captions, or multi-line paste (also accepts raw numeric tweet IDs).
 */
export function extractTweetUrls(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const text = raw.trim();
  if (!text) return out;

  for (const m of text.matchAll(TWEET_URL_GLOBAL_RE)) {
    const handle = m[1] || 'i';
    const id = m[2];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(`https://x.com/${handle}/status/${id}`);
  }

  // Fallback for plain numeric tweet IDs on separate lines/commas
  const tokens = text
    .replace(/,/g, '\n')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const token of tokens) {
    if (/^\d{10,25}$/.test(token) && !seen.has(token)) {
      seen.add(token);
      out.push(`https://x.com/i/status/${token}`);
    }
  }

  return out;
}

export function shortJobUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const m = /^\/([^/]+)\/status(?:es)?\/(\d+)/.exec(parsed.pathname);
    if (m && /(?:^|\.)(?:x|twitter)\.com$/i.test(parsed.hostname)) {
      const handle = m[1] === 'i' ? 'x.com' : `@${m[1]}`;
      return `${handle} / status/${m[2]}`;
    }
    return `${parsed.host}${parsed.pathname}${parsed.search}`.replace(/\/$/, '');
  } catch {
    return url;
  }
}

export function parseJobMeta(url: string): {
  author: string | null;
  shortId: string | null;
  fallback: string;
} {
  try {
    const parsed = new URL(url);
    const m = /^\/([^/]+)\/status(?:es)?\/(\d+)/.exec(parsed.pathname);
    if (
      m &&
      /(?:^|\.)(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com$/i.test(
        parsed.hostname,
      )
    ) {
      const author = m[1] === 'i' ? null : `@${m[1]}`;
      const id = m[2];
      const shortId = id.length > 6 ? `#${id.slice(-6)}` : `#${id}`;
      return {
        author,
        shortId,
        fallback: author ? `${author} ${shortId}` : `推文 ${shortId}`,
      };
    }
    const clean = `${parsed.host}${parsed.pathname}${parsed.search}`.replace(
      /\/$/,
      '',
    );
    return { author: null, shortId: null, fallback: clean || url };
  } catch {
    return { author: null, shortId: null, fallback: url };
  }
}

export function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  const digits = value >= 100 || i === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[i]}`;
}

export function formatCount(n?: number | null): string {
  if (n === null || n === undefined) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return '';
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}/${mo}/${da}`;
}

export function formatCompactDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  if (d.getFullYear() === new Date().getFullYear()) {
    return `${mo}/${da}`;
  }
  return `${d.getFullYear()}/${mo}/${da}`;
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  return formatDate(iso);
}

export function humanizeError(raw?: string | null): string {
  const detail = (raw ?? '').trim();
  if (!detail) return '下载失败，请重试';
  if (/unsupported url/i.test(detail)) return '暂不支持该链接来源';
  if (/private|protected|login|cookie|nsfw|age[- ]restricted/i.test(detail)) {
    return '内容受限，可能需要配置 X 登录 Cookie';
  }
  if (/timeout|timed out|connection|network|urlopen|ssl/i.test(detail)) {
    return '网络超时或连接失败，请重试';
  }
  if (/404|deleted|not found|suspended|no status found/i.test(detail)) {
    return '推文已删除或不可访问';
  }
  const firstLine = detail.split(/\r?\n/)[0].trim();
  return firstLine.length > 80 ? `${firstLine.slice(0, 78)}…` : firstLine;
}

export function getMetaParts(
  post: Post,
  media: MediaItem[],
  currentMedia: MediaItem | null,
): string[] {
  const specText = (() => {
    if (currentMedia?.width && currentMedia?.height) {
      return `${currentMedia.width} × ${currentMedia.height}`;
    }
    if (post.width && post.height) {
      return `${post.width} × ${post.height}`;
    }
    if (media.length > 1) return `${media.length} 项媒体`;
    if (post.media_kind === 'video') return '视频';
    if (post.media_kind === 'image') return '原图';
    return '纯文字';
  })();

  const sizeParts: string[] = [];
  const sz = post.total_size ?? post.size_bytes ?? 0;
  if (sz > 0) sizeParts.push(formatSize(sz));
  if (post.duration) sizeParts.push(formatDuration(post.duration));
  const sizeDurationText = sizeParts.join(' · ');

  return [
    specText,
    sizeDurationText || null,
    post.created_at ? formatDate(post.created_at) : null,
  ].filter((v): v is string => Boolean(v));
}
