/**
 * Popup thông báo ở trang chủ: mỗi thông báo là một trang (ảnh trên, chữ dưới).
 * Đóng rồi thì thôi trong lượt vào app này (sessionStorage), lần vào app sau lại hiện.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui'
import { Portal } from '@/components/Portal'
import type { Announcement } from '@/lib/adminApi'
import { cn } from '@/lib/cn'

const SEEN_KEY = 'announcements-seen'
const MAX_SHOWN = 5

export function seenAnnouncementsThisVisit() {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function activeAnnouncements(items: Announcement[], now = Date.now()) {
  return items.filter((a) => a.on && (!a.until || Date.parse(a.until) > now)).slice(0, MAX_SHOWN)
}

/** `onPreviewClose` = admin đang xem thử: luôn hiện, không ghi nhớ, nút Dùng thử không chuyển trang. */
export function AnnouncementPopup({ items, onPreviewClose, onDismiss, asOf }: { items: Announcement[]; onPreviewClose?: () => void; onDismiss?: () => void; asOf?: number }) {
  const preview = !!onPreviewClose
  const navigate = useNavigate()
  const [closed, setClosed] = useState(() => !preview && seenAnnouncementsThisVisit())
  const [page, setPage] = useState(0)
  const [dragX, setDragX] = useState(0)
  const touchX = useRef<number | null>(null)

  const shown = useMemo(() => activeAnnouncements(items, asOf), [items, asOf])
  const count = shown.length
  const open = !closed && count > 0

  const close = () => {
    if (preview) return onPreviewClose()
    setClosed(true)
    try {
      sessionStorage.setItem(SEEN_KEY, '1')
    } catch {
      /* bỏ qua */
    }
    onDismiss?.()
  }
  const go = (delta: number) => setPage((p) => Math.min(count - 1, Math.max(0, p + delta)))

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!open) return null
  const safePage = Math.min(page, count - 1)
  const a = shown[safePage]
  const heading = a.title || 'Thông báo'

  return (
    <Portal>
      <div role="presentation" onClick={close} className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={heading}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => {
            touchX.current = e.touches[0].clientX
            setDragX(0)
          }}
          onTouchMove={(e) => {
            if (touchX.current === null || count <= 1) return
            setDragX(e.touches[0].clientX - touchX.current)
          }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return
            const dx = e.changedTouches[0].clientX - touchX.current
            touchX.current = null
            setDragX(0)
            if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1)
          }}
          className="anim-pop relative flex max-h-[90dvh] w-full max-w-[480px] flex-col md:max-w-[720px] overflow-hidden rounded-[10px] border border-line bg-surface shadow-xl"
        >
          <button
            type="button"
            onClick={close}
            aria-label="Đóng thông báo"
            className="absolute right-2.5 top-2.5 z-10 flex size-8 items-center justify-center rounded-full bg-surface/90 text-ink-2 shadow-soft transition-colors hover:text-ink"
          >
            <X className="size-4" />
          </button>

          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div
              className={cn('flex items-start', !dragX && 'transition-transform duration-300 ease-out motion-reduce:transition-none')}
              style={{ transform: `translateX(calc(${-safePage * 100}% + ${dragX}px))` }}
            >
              {shown.map((item) => (
                <div key={item.id} className="w-full shrink-0">
                  {item.image ? <img src={item.image} alt="" className="max-h-[45dvh] w-full bg-sunken object-contain md:max-h-[60dvh]" /> : null}
                  {item.title || item.text ? (
                    <div className={cn('px-5 pb-1 pt-4 sm:px-6', !item.image && 'pr-12 pt-5')}>
                      {item.title ? <h2 className="text-[18px] font-bold tracking-tight text-ink md:text-[22px]">{item.title}</h2> : null}
                      {item.text ? <p className={cn('whitespace-pre-line text-[14px] leading-relaxed text-ink-2 md:text-[15.5px]', item.title && 'mt-1.5')}>{item.text}</p> : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-5 py-4 sm:px-6">
            {count > 1 ? (
              <div className="flex items-center">
                <button type="button" onClick={() => go(-1)} disabled={safePage === 0} aria-label="Thông báo trước" className="rounded p-1.5 text-ink-3 hover:text-ink disabled:opacity-30">
                  <ChevronLeft className="size-4" />
                </button>
                {shown.map((x, i) => (
                  <button key={x.id} type="button" onClick={() => setPage(i)} aria-label={`Thông báo ${i + 1} trên ${count}`} aria-current={i === safePage} className="p-1">
                    <span className={cn('block size-2 rounded-full transition-colors', i === safePage ? 'bg-clay' : 'bg-line-2')} />
                  </button>
                ))}
                <button type="button" onClick={() => go(1)} disabled={safePage === count - 1} aria-label="Thông báo sau" className="rounded p-1.5 text-ink-3 hover:text-ink disabled:opacity-30">
                  <ChevronRight className="size-4" />
                </button>
              </div>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="soft" size="sm" onClick={close}>
                Đóng
              </Button>
              {a.tryPath ? (
                <Button
                  variant="clay"
                  size="sm"
                  onClick={() => {
                    close()
                    if (!preview) navigate(a.tryPath)
                  }}
                >
                  Dùng thử
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  )
}
