import { useEffect } from 'react'

function hasScrollableAncestor(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null
  while (el && el !== document.body && el !== document.documentElement) {
    const cs = window.getComputedStyle(el)
    const canScrollY =
      (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight
    const canScrollX =
      (cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth
    if (canScrollY || canScrollX) return true
    el = el.parentElement
  }
  return false
}

/**
 * Prevent background page scrolling while an overlay is open without
 * mutating `html`/`body` overflow (so scrollbars never flash or clip
 * `position: fixed` overlays on Chromium).
 */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.cancelable) return
      if (hasScrollableAncestor(e.target)) return
      e.preventDefault()
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!e.cancelable) return
      if (hasScrollableAncestor(e.target)) return
      e.preventDefault()
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchmove', onTouchMove)
    }
  }, [active])
}
