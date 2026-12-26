import { useCallback, useEffect, useRef, useState } from 'react'
import { Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import type { MediaItem } from '@/lib/types'
import { formatDuration } from '@/lib/format'

/**
 * Stable-size video player for the fullscreen lightbox.
 *
 * The default `<video controls>` element sizes itself only once metadata has
 * loaded, which makes it appear small and then jump to full size. Here the
 * container reserves its aspect ratio up front (from the recorded media
 * dimensions, falling back to 16:9), so layout is stable before the first
 * frame arrives. A poster renders immediately and custom controls take over.
 */
export function VideoPlayer({
  item,
  poster,
  active = true,
  autoPlay = false,
  loop = false,
  muted: controlledMuted,
  onMutedChange,
}: {
  item: MediaItem
  poster?: string | null
  active?: boolean
  autoPlay?: boolean
  loop?: boolean
  muted?: boolean
  onMutedChange?: (muted: boolean) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const seekRef = useRef<HTMLDivElement>(null)

  const [playing, setPlaying] = useState(false)
  const [internalMuted, setInternalMuted] = useState(false)
  const isMuted = controlledMuted ?? internalMuted
  const mutedRef = useRef(isMuted)
  const onMutedChangeRef = useRef(onMutedChange)
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    mutedRef.current = isMuted
    onMutedChangeRef.current = onMutedChange
  }, [isMuted, onMutedChange])
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [seeking, setSeeking] = useState(false)
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)

  const mediaW = item.width || naturalSize?.w || 0
  const mediaH = item.height || naturalSize?.h || 0
  const ratio = mediaW > 0 && mediaH > 0 ? mediaW / mediaH : 16 / 9
  const ar = mediaW > 0 && mediaH > 0 ? `${mediaW} / ${mediaH}` : '16 / 9'

  const togglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) v.play().catch(() => {})
    else v.pause()
  }, [])

  const toggleMute = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    const next = !isMuted
    v.muted = next
    if (onMutedChange) onMutedChange(next)
    else setInternalMuted(next)
  }, [isMuted, onMutedChange])

  const seekTo = useCallback((ratio: number) => {
    const v = videoRef.current
    if (!v || !Number.isFinite(v.duration)) return
    const t = Math.max(0, Math.min(1, ratio)) * v.duration
    v.currentTime = t
    setCurrent(t)
  }, [])

  const ratioFromEvent = useCallback((clientX: number) => {
    const el = seekRef.current
    if (!el) return 0
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return 0
    return (clientX - rect.left) / rect.width
  }, [])

  const toggleFullscreen = useCallback(() => {
    const el = wrapRef.current
    if (!el) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      el.requestFullscreen?.().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onTime = () => setCurrent(v.currentTime)
    const onMeta = () => {
      setDuration(v.duration || 0)
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        setNaturalSize({ w: v.videoWidth, h: v.videoHeight })
      }
    }
    const onProgress = () => {
      if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1))
    }
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onEnded = () => setPlaying(false)
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('progress', onProgress)
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('ended', onEnded)
    return () => {
      v.removeEventListener('timeupdate', onTime)
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('progress', onProgress)
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('ended', onEnded)
    }
  }, [])

  useEffect(() => {
    setPlaying(false)
    setCurrent(0)
    setDuration(0)
    setBuffered(0)
    setNaturalSize(null)
  }, [item.url])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.muted = isMuted
  }, [isMuted, item.url])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    if (!active) {
      v.pause()
      if (v.currentTime !== 0) {
        try {
          v.currentTime = 0
        } catch {
          /* ignore before metadata */
        }
      }
      setPlaying(false)
      setCurrent(0)
      return
    }
    if (autoPlay) {
      v.muted = mutedRef.current
      const p = v.play()
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (!v.muted) {
            v.muted = true
            if (onMutedChangeRef.current) onMutedChangeRef.current(true)
            else setInternalMuted(true)
            v.play().catch(() => {})
          }
        })
      }
    }
  }, [active, autoPlay, item.url])

  const pct = duration ? (current / duration) * 100 : 0
  const bufPct = duration ? (buffered / duration) * 100 : 0

  return (
    <div
      className="flex size-full min-h-0 items-center justify-center"
      style={{ containerType: 'size' }}
    >
      <div
        ref={wrapRef}
        className="group relative max-h-full max-w-full overflow-hidden rounded-xl bg-black ring-1 ring-black/[0.08] shadow-[0_12px_36px_-16px_rgba(0,0,0,0.14)] dark:ring-white/[0.12] dark:shadow-[0_16px_44px_-12px_rgba(0,0,0,0.6)] [&:fullscreen]:!h-full [&:fullscreen]:!w-full [&:fullscreen]:!rounded-none [&:fullscreen]:!ring-0"
        style={{
          aspectRatio: ar,
          width: `min(100cqw, calc(100cqh * ${ratio}))`,
        }}
      >
        <video
          ref={videoRef}
          src={item.url}
          poster={poster || undefined}
          playsInline
          loop={loop}
          preload={active ? 'auto' : 'metadata'}
          muted={isMuted}
          onClick={togglePlay}
          className="absolute inset-0 h-full w-full cursor-pointer object-contain"
        />

      {!playing ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="播放"
          className="absolute left-1/2 top-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/20 backdrop-blur-md transition hover:bg-black/60"
        >
          <Play className="size-8 fill-current" />
        </button>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/70 to-transparent px-3 pt-10 pb-2 text-white">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? '暂停' : '播放'}
          className="text-white/90 transition hover:text-white"
        >
          {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
        </button>

        <span className="text-xs tabular-nums text-white/90">{formatDuration(current)}</span>

        <div
          ref={seekRef}
          className="relative h-1.5 flex-1 cursor-pointer rounded-full bg-white/25"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setSeeking(true)
            seekTo(ratioFromEvent(e.clientX))
          }}
          onPointerMove={(e) => {
            if (seeking) seekTo(ratioFromEvent(e.clientX))
          }}
          onPointerUp={() => setSeeking(false)}
          onPointerCancel={() => setSeeking(false)}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white/40"
            style={{ width: `${bufPct}%` }}
          />
          <div className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${pct}%` }} />
        </div>

        <span className="text-xs tabular-nums text-white/90">
          {formatDuration(duration || item.duration)}
        </span>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? '取消静音' : '静音'}
          className="text-white/90 transition hover:text-white"
        >
          {isMuted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="全屏"
          className="text-white/90 transition hover:text-white"
        >
          <Maximize className="size-5" />
        </button>
      </div>
      </div>
    </div>
  )
}