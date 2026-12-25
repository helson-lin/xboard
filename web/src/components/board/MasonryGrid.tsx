import { useEffect, useRef, type ReactNode } from 'react'

const ROW_HEIGHT = 8

/**
 * Responsive Mobbin-style masonry grid:
 * - Mobile (<640px): 2 columns (12px gap)
 * - Tablet (640-1023px): 3 columns (18px gap)
 * - Desktop (1024-1535px): 4 columns (22px gap)
 * - Ultrawide (>=1536px): 5 columns (22px gap)
 * Measures each child's real height via ResizeObserver so there are zero
 * vertical voids or stretched short cards.
 */
export function MasonryGrid({
  children,
  className = '',
  columnsClassName = 'grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-4 lg:gap-x-5 lg:gap-y-6 2xl:grid-cols-5',
}: {
  children: ReactNode
  className?: string
  columnsClassName?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let frame = 0
    const layout = () => {
      frame = 0
      const styles = window.getComputedStyle(el)
      const rowGap = Number.parseFloat(styles.rowGap) || 16
      const items = Array.from(el.children) as HTMLElement[]
      const spans = items.map((item) => {
        const height = item.getBoundingClientRect().height
        return Math.max(
          1,
          Math.ceil((height + rowGap) / (ROW_HEIGHT + rowGap)),
        )
      })
      for (let i = 0; i < items.length; i++) {
        const next = `span ${spans[i]}`
        if (items[i].style.gridRowEnd !== next) {
          items[i].style.gridRowEnd = next
        }
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(layout)
    }

    schedule()
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    for (const item of Array.from(el.children)) observer.observe(item)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [children, columnsClassName])

  return (
    <div
      ref={ref}
      className={`grid items-start ${columnsClassName} ${className}`}
      style={{
        gridAutoRows: `${ROW_HEIGHT}px`,
      }}
    >
      {children}
    </div>
  )
}
