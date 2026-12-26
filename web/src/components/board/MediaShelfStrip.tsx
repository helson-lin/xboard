import { useEffect, useMemo, useRef, useState } from 'react'
import { Play } from 'lucide-react'

import { isVideoMedia } from '@/lib/format'
import type { MediaItem } from '@/lib/types'
import { cn } from '@/lib/utils'

type ShelfMotion = 'subtle' | 'minimal'

function getSliceSpec(count: number): {
  idle: number
  expanded: number
  radiusClass: string
} {
  if (count <= 4) {
    return { idle: 40, expanded: 56, radiusClass: 'rounded-[6px]' }
  }
  if (count <= 8) {
    return { idle: 26, expanded: 58, radiusClass: 'rounded-[6px]' }
  }
  if (count <= 14) {
    return { idle: 18, expanded: 58, radiusClass: 'rounded-[6px]' }
  }
  return { idle: 12, expanded: 58, radiusClass: 'rounded-[4px]' }
}

export function MediaShelfStrip({
  media,
  activeIndex,
  onSelect,
  posterUrl,
  motion = 'subtle',
  className,
}: {
  media: MediaItem[]
  activeIndex: number
  onSelect: (index: number) => void
  posterUrl?: string | null
  motion?: ShelfMotion
  className?: string
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const debounceRef = useRef<number | null>(null)
  const preloadedRef = useRef<Set<string>>(new Set())
  const mobileBtnRefs = useRef<(HTMLButtonElement | null)[]>([])

  const count = media.length
  const safeActive = Math.min(Math.max(0, activeIndex), Math.max(0, count - 1))
  const spec = useMemo(() => getSliceSpec(count), [count])
  const expandedIndex = hoveredIndex ?? safeActive

  const clearDebounce = () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
  }

  useEffect(() => clearDebounce, [])

  // Silently preload adjacent or all non-video frames to prevent flicker on hover scrubbing.
  useEffect(() => {
    if (count <= 1) return
    const start = count <= 12 ? 0 : Math.max(0, safeActive - 3)
    const end = count <= 12 ? count - 1 : Math.min(count - 1, safeActive + 3)
    for (let i = start; i <= end; i++) {
      const item = media[i]
      if (!item || isVideoMedia(item) || !item.url) continue
      if (preloadedRef.current.has(item.url)) continue
      preloadedRef.current.add(item.url)
      const img = new Image()
      img.src = item.url
    }
  }, [media, count, safeActive])

  // Keep active frame centered in the scrollable mobile strip without scrolling ancestor feeds.
  useEffect(() => {
    const el = mobileBtnRefs.current[safeActive]
    const scroller = el?.parentElement
    if (!el || !scroller || el.offsetParent === null) return
    const elRect = el.getBoundingClientRect()
    const scrollerRect = scroller.getBoundingClientRect()
    const targetLeft =
      scroller.scrollLeft +
      (elRect.left - scrollerRect.left) -
      (scroller.clientWidth - el.clientWidth) / 2
    scroller.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' })
  }, [safeActive])

  if (count <= 1) return null

  const handlePointerEnter = (index: number, pointerType: string) => {
    if (pointerType === 'touch') return
    setHoveredIndex(index)
    clearDebounce()
    if (index === safeActive) return
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null
      onSelect(index)
    }, 50)
  }

  const handleContainerPointerLeave = () => {
    clearDebounce()
    setHoveredIndex(null)
  }

  const handleImmediateSelect = (index: number) => {
    clearDebounce()
    setHoveredIndex(null)
    if (index !== safeActive) onSelect(index)
  }

  const desktopTransition =
    motion === 'subtle'
      ? 'transition-[width,transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
      : 'transition-[width,opacity] duration-100 ease-out motion-reduce:transition-none'

  return (
    <div
      className={cn(
        'flex w-full min-w-0 max-w-[min(100%,680px)] shrink-0 items-center overflow-hidden rounded-2xl border border-border bg-card/92 px-2.5 py-2 shadow-sm backdrop-blur-md sm:inline-flex sm:w-auto sm:overflow-visible sm:pt-2.5 sm:pb-2',
        className,
      )}
      aria-label="多帧切换条"
      onWheel={(e) => e.stopPropagation()}
      onPointerLeave={handleContainerPointerLeave}
    >
      {/* Desktop: Adaptive abstract bookshelf spine strip */}
      <div className="hidden items-center gap-1 sm:flex">
        {media.map((m, i) => {
          const active = i === safeActive
          const hovered = i === hoveredIndex && !active
          const expanded = i === expandedIndex
          const isVid = isVideoMedia(m)
          const thumb = isVid ? posterUrl : m.url
          return (
            <button
              key={m.id ?? `${m.url}-${i}`}
              type="button"
              data-shelf-slice={i}
              aria-label={`查看第 ${i + 1} 帧`}
              aria-current={active ? 'true' : undefined}
              onPointerEnter={(e) => handlePointerEnter(i, e.pointerType)}
              onFocus={() => handleImmediateSelect(i)}
              onClick={(e) => {
                e.stopPropagation()
                handleImmediateSelect(i)
              }}
              style={{ width: expanded ? spec.expanded : spec.idle, height: 48 }}
              className={cn(
                'relative shrink-0 overflow-hidden bg-secondary outline-none after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/[0.08] focus-visible:ring-2 focus-visible:ring-ring dark:after:ring-white/[0.12]',
                spec.radiusClass,
                desktopTransition,
                active
                  ? 'z-10 opacity-100 ring-[1.5px] ring-foreground ring-offset-1 ring-offset-card'
                  : hovered
                    ? 'z-10 opacity-100 ring-1 ring-foreground/45'
                    : 'opacity-75 hover:opacity-100',
                motion === 'subtle' && expanded && '-translate-y-0.5',
              )}
            >
              {thumb ? (
                <img
                  src={thumb}
                  alt=""
                  draggable={false}
                  className="size-full object-cover object-center"
                />
              ) : (
                <span className="flex size-full items-center justify-center bg-neutral-800" />
              )}
              {isVid ? (
                <span
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  aria-hidden="true"
                >
                  <span className="flex size-5 items-center justify-center rounded-full bg-black/55 text-white">
                    <Play className="ml-0.5 size-2.5 fill-current" />
                  </span>
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {count >= 5 ? (
        <span className="ml-2 hidden shrink-0 select-none border-l border-border/70 pl-2 text-[11px] font-medium tabular-nums text-subtle sm:inline">
          {safeActive + 1} / {count}
        </span>
      ) : null}

      {/* Mobile: Scrollable equal-width thumbnail strip */}
      <div className="flex w-full min-w-0 flex-1 items-center gap-2 sm:hidden">
        <div className="no-scrollbar scroll-fade-x flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-1 py-1 pr-4">
          {media.map((m, i) => {
            const active = i === safeActive
            const isVid = isVideoMedia(m)
            const thumb = isVid ? posterUrl : m.url
            return (
              <button
                key={m.id ?? `${m.url}-${i}`}
                ref={(el) => {
                  mobileBtnRefs.current[i] = el
                }}
                type="button"
                aria-label={`查看第 ${i + 1} 帧`}
                aria-current={active ? 'true' : undefined}
                onClick={(e) => {
                  e.stopPropagation()
                  handleImmediateSelect(i)
                }}
                className={cn(
                  'relative size-10 shrink-0 overflow-hidden rounded-lg bg-secondary after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/[0.08] dark:after:ring-white/[0.12]',
                  active
                    ? 'opacity-100 ring-2 ring-foreground ring-offset-1 ring-offset-card'
                    : 'opacity-55',
                )}
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    draggable={false}
                    className="size-full object-cover object-center"
                  />
                ) : (
                  <span className="flex size-full items-center justify-center bg-neutral-800" />
                )}
                {isVid ? (
                  <span
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <span className="flex size-4.5 items-center justify-center rounded-full bg-black/55 text-white">
                      <Play className="ml-0.5 size-2.5 fill-current" />
                    </span>
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
        <span className="shrink-0 select-none border-l border-border/70 pl-2 text-[11px] font-medium tabular-nums text-subtle">
          {safeActive + 1} / {count}
        </span>
      </div>
    </div>
  )
}
