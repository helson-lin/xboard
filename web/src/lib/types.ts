/** Shapes returned by the XBoard FastAPI backend. */

export type MediaKind = 'video' | 'image' | 'text' | 'gif' | string

export interface MediaItem {
  id?: number
  post_id?: string
  kind: MediaKind
  path?: string
  url: string
  mime?: string
  width?: number | null
  height?: number | null
  duration?: number | null
  filesize?: number | null
  position?: number | null
}

export interface Post {
  id: string
  url: string
  author_name?: string | null
  author_handle?: string | null
  author_avatar?: string | null
  author_verified?: number | boolean | null
  text?: string | null
  lang?: string | null
  created_at?: string | null
  favorite_count?: number | null
  reply_count?: number | null
  media_kind?: MediaKind | null
  duration?: number | null
  width?: number | null
  height?: number | null
  poster_path?: string | null
  poster_url?: string | null
  note?: string | null
  status: 'ready' | 'failed' | 'pending' | string
  error?: string | null
  source?: string | null
  tagged_at?: string | null
  added_at?: string | null
  total_size?: number | null
  size_bytes?: number | null
  has_video?: boolean | number | null
  tags: string[]
  media: MediaItem[]
  videos?: MediaItem[]
  images?: MediaItem[]
}

export interface PostsPage {
  items: Post[]
  total: number
  limit: number
  offset: number
}

export interface Tag {
  id: number | null
  name: string
  color?: string | null
  kind?: string | null
  count: number
}

export interface Author {
  author_handle: string
  author_name?: string | null
  author_avatar?: string | null
  count: number
}

export interface Stats {
  posts: number
  ready: number
  failed: number
  videos: number
  images: number
  size: number
  pending_jobs: number
  tags: number
  last_added?: string | null
  disk_free: number
}

export type PageKey = 'board' | 'tags' | 'jobs' | 'settings'

export interface Job {
  id: string
  url: string
  post_id?: string | null
  status: 'queued' | 'running' | 'done' | 'failed' | string
  stage?: string | null
  progress?: number | null
  message?: string | null
  error?: string | null
  created_at?: string | null
  started_at?: string | null
  finished_at?: string | null
  updated_at?: string | null
}

export interface Settings {
  [key: string]: unknown
  cookies_present?: boolean
  llm_api_key?: string
  max_height?: number
  concurrent_downloads?: number
  concurrency?: number
  auto_tag?: boolean
  public_require_auth?: boolean
}

export type TunnelProvider = 'cloudflared' | 'frpc'
export type TunnelRunStatus = 'stopped' | 'starting' | 'running' | 'error'

export interface TunnelConfig {
  provider: TunnelProvider
  auto_start: boolean
  local_port: number
  cf_mode: 'quick' | 'named'
  cf_token: string
  cf_public_url: string
  cf_protocol: 'auto' | 'http2' | 'quic'
  cf_binary_path: string
  frp_mode: 'form' | 'toml'
  frp_server_addr: string
  frp_server_port: number
  frp_auth_token: string
  frp_proxy_name: string
  frp_proxy_type: 'http' | 'https' | 'tcp'
  frp_custom_domain: string
  frp_remote_port: number
  frp_public_url: string
  frp_raw_toml: string
  frp_binary_path: string
  has_cf_token?: boolean
  has_frp_token?: boolean
}

export interface TunnelBinaryInfo {
  installed: boolean
  path: string
  installing: boolean
}

export interface TunnelStatus {
  status: TunnelRunStatus
  active_provider: TunnelProvider | null
  pid: number | null
  uptime_sec: number
  public_url: string
  error: string
  logs: string[]
  lan_urls: string[]
  binaries: {
    cloudflared: TunnelBinaryInfo
    frpc: TunnelBinaryInfo
  }
  config: TunnelConfig
}

export type SortKey = 'new' | 'old' | 'added' | 'size' | 'duration'

export interface Filters {
  tag: string | null
  kind: string | null
  q: string
  author: string | null
  sort: SortKey
}