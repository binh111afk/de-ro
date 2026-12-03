/** Neo menu trong phần màn hình còn nhìn thấy, kể cả khi bàn phím mobile mở. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export interface PopoverPos {
  top: number
  left: number
  width: number
  maxHeight: number
  placement: 'below' | 'above'
}

export function useAnchoredPopover(open: boolean, minWidth = 220, menuRef?: RefObject<HTMLElement | null>) {
  const triggerRef = useRef<HTMLElement | null>(null)
  const [pos, setPos] = useState<PopoverPos | null>(null)

  const sync = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const viewport = window.visualViewport
    const viewportTop = viewport?.offsetTop ?? 0
    const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
    const maxAllowed = Math.max(0, window.innerWidth - 16)
    const width = Math.min(Math.max(rect.width, minWidth), maxAllowed)
    const menuWidth = Math.min(Math.max(menuRef?.current?.offsetWidth ?? 0, width), maxAllowed)
    const menuHeight = menuRef?.current?.scrollHeight ?? 300
    const gap = 6
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8))
    const below = Math.max(0, viewportBottom - rect.bottom - gap - 8)
    const above = Math.max(0, rect.top - gap - viewportTop - 8)
    const placement = menuHeight <= below || below >= above ? 'below' : 'above'
    const top = placement === 'below' ? Math.max(viewportTop + 8, rect.bottom + gap) : Math.min(viewportBottom - 8, rect.top - gap)
    const next: PopoverPos = { top, left, width, maxHeight: placement === 'below' ? below : above, placement }
    setPos((prev) => prev && Object.keys(next).every((key) => prev[key as keyof PopoverPos] === next[key as keyof PopoverPos]) ? prev : next)
  }, [minWidth, menuRef])

  useLayoutEffect(() => {
    if (!open) return
    sync()
    const menu = menuRef?.current
    if (!menu) return
    const observer = new ResizeObserver(sync)
    observer.observe(menu)
    return () => observer.disconnect()
  }, [open, sync, menuRef])

  useEffect(() => {
    if (!open) return
    window.addEventListener('scroll', sync, true)
    window.addEventListener('resize', sync)
    window.visualViewport?.addEventListener('resize', sync)
    window.visualViewport?.addEventListener('scroll', sync)
    return () => {
      window.removeEventListener('scroll', sync, true)
      window.removeEventListener('resize', sync)
      window.visualViewport?.removeEventListener('resize', sync)
      window.visualViewport?.removeEventListener('scroll', sync)
    }
  }, [open, sync])

  return { triggerRef, pos }
}

/** Gán vào menu đã thoát khỏi ancestor có transform (vd. qua Portal). */
export function popoverStyle(pos: PopoverPos | null): React.CSSProperties {
  if (!pos) return { position: 'fixed', top: 0, left: 0, visibility: 'hidden' }
  return {
    position: 'fixed',
    top: pos.placement === 'above' ? undefined : pos.top,
    bottom: pos.placement === 'above' ? window.innerHeight - pos.top : undefined,
    left: pos.left,
    minWidth: pos.width,
    maxWidth: 'calc(100vw - 16px)',
    maxHeight: pos.maxHeight,
    overflowY: 'auto',
    overscrollBehavior: 'contain',
  }
}
