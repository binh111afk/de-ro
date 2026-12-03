import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { dialog } from '@/components/Dialog'
import { apiFetch } from '@/lib/apiFetch'
import { cn } from '@/lib/cn'
import { CONTACT } from '@/lib/contact'
import { lastAiQuota, reportQuota, TOKENS_PER_POINT, type AiQuota } from '@/lib/llm'
import { usePricingAccess } from '@/lib/usePricingAccess'

interface State {
  /** token còn lại */
  left: number
  /** mốc 100%: tổng token đã được cộng (tặng, nạp) cộng hạn mức tháng, không thấp hơn số còn lại */
  ref: number
  unlimited: boolean
}

const LOW_POINTS = 20
const R = 8.5
const C = 2 * Math.PI * R

const fromQuota = (q: AiQuota & { base?: number }, granted: number): State => {
  const left = Math.max(0, q.limit - q.used)
  return { left, ref: Math.max(left, (q.base ?? 0) + granted), unlimited: false }
}

/** Mở popup thông báo tạm dừng nạp điểm qua web, hướng dẫn liên hệ Zalo. */
export function showTopupPausedDialog() {
  void dialog.show(
    <p>
      Tạm dừng nạp điểm — liên hệ Zalo{' '}
      <a
        href={CONTACT.zalo}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-clay underline underline-offset-2"
      >
        {CONTACT.phone}
      </a>{' '}
      để nạp
    </p>,
    'Tạm dừng nạp điểm',
  )
}

/** Link tới trang nạp điểm; khi trang nạp đang đóng thì bấm để mở popup liên hệ Zalo. */
export function TopupLink({ className }: { className?: string }) {
  const canPay = usePricingAccess() === true
  return canPay ? (
    <Link to="/bang-gia" className={className}>Nạp điểm</Link>
  ) : (
    <button type="button" onClick={showTopupPausedDialog} className={className}>Nạp điểm</button>
  )
}

/** Vòng điểm AI còn lại ở khung chat; bấm mở thanh nổi nhỏ. Ẩn khi chưa biết hạn mức (khách, máy dev). */
export function AiQuotaRing({ className }: { className?: string }) {
  const [state, setState] = useState<State | null>(() => (lastAiQuota ? fromQuota(lastAiQuota, 0) : null))
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      apiFetch('/api/quota')
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { quota: (AiQuota & { base?: number }) | null; granted?: number; unlimited?: boolean }) => {
          if (!alive) return
          if (d.unlimited) setState({ left: 0, ref: 1, unlimited: true })
          else if (d.quota) {
            setState(fromQuota(d.quota, Number(d.granted) || 0))
            // mốc để các lượt chat tính được số điểm đã tiêu ngay từ lượt đầu
            reportQuota(d.quota)
          }
        })
        .catch(() => {})
    void load()
    const onQuota = (e: Event) => {
      const q = (e as CustomEvent<AiQuota>).detail
      setState((s) => {
        const next = fromQuota(q, 0)
        return { ...next, ref: Math.max(next.left, s && !s.unlimited ? s.ref : 0) }
      })
    }
    window.addEventListener('ai-quota', onQuota)
    window.addEventListener('focus', load)
    return () => {
      alive = false
      window.removeEventListener('ai-quota', onQuota)
      window.removeEventListener('focus', load)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!state) return null
  const points = Math.floor(state.left / TOKENS_PER_POINT)
  const fraction = state.unlimited ? 1 : Math.min(1, state.left / Math.max(state.ref, 1))
  const low = !state.unlimited && points < LOW_POINTS
  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        aria-label="Điểm AI"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tip={open ? undefined : 'Điểm AI'}
        onClick={() => setOpen((o) => !o)}
        className="flex size-6 items-center justify-center rounded-full hover:bg-sunken"
      >
        <svg viewBox="0 0 22 22" className="size-4 -rotate-90" aria-hidden="true">
          <circle cx="11" cy="11" r={R} fill="none" strokeWidth="2.5" className="stroke-line-2" />
          <circle
            cx="11"
            cy="11"
            r={R}
            fill="none"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - fraction)}
            className={cn('transition-[stroke-dashoffset] duration-500', low ? 'stroke-clay-deep' : 'stroke-clay')}
          />
        </svg>
      </button>
      {open ? (
        <div role="dialog" aria-label="Điểm AI" className="anim-pop absolute right-0 bottom-[calc(100%+8px)] z-30 flex items-center gap-3 whitespace-nowrap rounded-[8px] border border-line-2 bg-surface px-3 py-2 text-[13px] shadow-[0_6px_20px_rgba(0,0,0,0.16)]">
          {state.unlimited ? (
            <span className="font-semibold text-ink">Không giới hạn</span>
          ) : (
            <span className="text-ink-3">
              <span className={cn('tnum text-[14px] font-semibold', low ? 'text-clay-deep' : 'text-ink')}>{points.toLocaleString('vi-VN')}</span> điểm còn lại
            </span>
          )}
          {!state.unlimited ? <TopupLink className="font-semibold text-clay hover:underline" /> : null}
        </div>
      ) : null}
    </div>
  )
}
