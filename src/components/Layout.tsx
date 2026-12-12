import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Coins, LogOut, Menu, MessageSquare, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useAnimatedPresence } from '@/lib/useAnimatedPresence'
import { Button, inputClass } from '@/components/ui'
import { signOut } from '@/lib/auth'
import { useSession } from '@/lib/useSession'
import { submitFeedback } from '@/lib/community'
import { dialog } from '@/components/Dialog'
import { showTopupPausedDialog } from '@/components/AiQuotaRing'
import { Avatar } from '@/components/Avatar'
import { usePricingAccess } from '@/lib/usePricingAccess'
import { ContactLinks } from '@/components/ContactLinks'
import { CONTACT } from '@/lib/contact'

/**
 * Thanh nav chính — chỉ 4 mục, mỗi mục nằm trên MỘT dòng (không xuống
 * dòng như bản trước). Các route còn lại (Soạn slide, Đề của tôi, Chấm bài)
 * vẫn tồn tại, chỉ không đưa lên thanh nav — vào được từ footer/trang con.
 */
const NAV = [
  { to: '/', label: 'Trang chủ', end: true },
  { to: '/soan-de', label: 'Soạn đề' },
  { to: '/tao-de-online', label: 'Tạo đề online', beta: true },
  { to: '/de-cong-dong', label: 'Đề cộng đồng' },
  { to: '/kho-tai-lieu', label: 'Kho tài liệu' },
]

/** nhãn tính năng đang thử nghiệm cạnh mục nav */
function BetaTag() {
  return <span className="ml-1.5 rounded-full bg-clay-soft px-1.5 py-px align-[2px] text-[10px] font-bold uppercase tracking-wide text-clay">Beta</span>
}

/**
 * Logo "đề rõ" — file SVG gốc ở `public/brand/logo-de-ro.svg`
 * (mark + chữ, 194×72). Dùng thẳng file gốc để giữ nguyên nét chữ.
 */
function Logo({ className }: { className?: string }) {
  return (
    <img src="/brand/logo-de-ro.svg" alt="đề rõ" width={194} height={72} className={className} />
  )
}

export function Header() {
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuAnim = useAnimatedPresence(menuOpen, 140)
  const location = useLocation()
  const session = useSession()
  const canPay = usePricingAccess() === true
  const nav = NAV

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => setMenuOpen(false), [location.pathname])

  return (
    <header
      className={cn(
        'sticky top-0 z-40 transition-all duration-500',
        scrolled
          ? 'border-b border-line/70 bg-canvas/80 backdrop-blur-xl backdrop-saturate-150'
          : 'border-b border-transparent bg-canvas',
      )}
    >
      <div className="mx-auto flex h-[68px] max-w-[1180px] items-center gap-3 px-5 sm:px-6">
        <Link to="/" className="group flex shrink-0 items-center" aria-label="đề rõ — trang chủ">
          <Logo className="h-9 w-auto transition-transform duration-500 group-hover:scale-105" />
        </Link>

        <nav className="ml-4 hidden items-center gap-0.5 lg:flex">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'relative whitespace-nowrap rounded-full px-3.5 py-2 text-[13.5px] font-semibold transition-colors duration-300',
                  isActive ? 'text-ink' : 'text-ink-3 hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {item.label}
                  {'beta' in item && item.beta ? <BetaTag /> : null}
                  {isActive ? (
                    <span className="absolute inset-x-3.5 -bottom-0.5 h-[3px] rounded-full bg-clay/70" />
                  ) : null}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {canPay ? (
            <Link to="/bang-gia" className="hidden lg:block" aria-label="Nạp điểm">
              <Button variant="primary" size="sm" className="whitespace-nowrap max-xl:px-2.5" data-tip="Nạp điểm">
                <Coins className="size-4 xl:hidden" />
                <span className="max-xl:hidden">Nạp điểm</span>
              </Button>
            </Link>
          ) : (
            <span className="hidden lg:block">
              <Button
                variant="primary"
                size="sm"
                className="whitespace-nowrap max-xl:px-2.5"
                data-tip="Nạp điểm"
                aria-label="Nạp điểm"
                onClick={showTopupPausedDialog}
              >
                <Coins className="size-4 xl:hidden" />
                <span className="max-xl:hidden">Nạp điểm</span>
              </Button>
            </span>
          )}

          {session ? (
            <div className="hidden items-center gap-1 md:flex">
              <Link
                to="/ho-so"
                className="flex max-w-[150px] items-center gap-2 xl:max-w-[220px] rounded-full bg-cream py-1.5 pl-1.5 pr-3.5 text-[13px] font-semibold text-ink shadow-soft transition-colors hover:text-clay"
              >
                <Avatar
                  src={session.user.avatar}
                  name={session.user.name ?? session.user.email}
                  className="size-7 text-[10.5px]"
                  fallbackClassName="bg-clay font-bold text-white"
                />
                <span className="truncate">{session.user.name ?? session.user.email}</span>
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="Đăng xuất"
                data-tip="Đăng xuất"
                className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold text-ink-3 transition-colors hover:text-ink max-xl:px-2"
              >
                <LogOut className="size-3.5" />
                <span className="max-xl:hidden">Đăng xuất</span>
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-1.5 md:flex">
              <Link
                to="/dang-nhap"
                className="whitespace-nowrap rounded-full px-3.5 py-2 text-[13.5px] font-semibold text-ink-3 transition-colors hover:text-ink"
              >
                Đăng nhập
              </Link>
              <Link to="/dang-ky">
                <Button variant="outline" size="sm" className="whitespace-nowrap">
                  Đăng ký
                </Button>
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex size-10 items-center justify-center rounded-[6px] bg-cream text-ink shadow-soft lg:hidden"
            aria-label="Menu"
          >
            {menuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
          </button>
        </div>
      </div>

      {menuAnim.mounted ? (
        <div className={cn('border-t border-line/70 bg-canvas/95 backdrop-blur-xl lg:hidden', menuAnim.closing ? 'slide-out-up' : 'anim-slide')}>
          <div className="mx-auto max-w-[1180px] px-5 py-2.5 sm:px-6">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'block rounded-[6px] px-3 py-2.5 text-[14.5px] font-semibold',
                    isActive ? 'bg-sunken text-clay' : 'text-ink-2',
                  )
                }
              >
                {item.label}
                {'beta' in item && item.beta ? <BetaTag /> : null}
              </NavLink>
            ))}
            {canPay ? (
              <Link to="/bang-gia" className="mt-2 block">
                <Button variant="primary" className="w-full">
                  Nạp điểm
                </Button>
              </Link>
            ) : (
              <Button
                variant="primary"
                className="mt-2 w-full"
                onClick={() => {
                  setMenuOpen(false)
                  showTopupPausedDialog()
                }}
              >
                Nạp điểm
              </Button>
            )}
            <div className="mt-2 border-t border-line/70 pt-2 md:hidden">
              {session ? (
                <>
                  <Link to="/ho-so" className="block rounded-[6px] px-3 py-2.5 text-[14.5px] font-semibold text-ink-2">
                    Hồ sơ
                  </Link>
                  <p className="truncate px-3 py-2 text-[13.5px] text-ink-3">
                    {session.user.name ? `${session.user.name} · ${session.user.email}` : session.user.email}
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="block w-full rounded-[6px] px-3 py-2.5 text-left text-[14.5px] font-semibold text-ink-2"
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <>
                  <Link to="/dang-nhap" className="block rounded-[6px] px-3 py-2.5 text-[14.5px] font-semibold text-ink-2">
                    Đăng nhập
                  </Link>
                  <Link to="/dang-ky" className="block rounded-[6px] px-3 py-2.5 text-[14.5px] font-semibold text-ink-2">
                    Đăng ký
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  )
}

export function Footer() {
  const session = useSession()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  const handleOpenFeedback = () => {
    if (session?.user.email) setEmail(session.user.email)
    setFeedbackOpen(true)
  }

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!message.trim()) return
    setSending(true)
    try {
      await submitFeedback({
        message,
        email: email || undefined,
        page: typeof window !== 'undefined' ? window.location.pathname + window.location.search : undefined,
      })
      setFeedbackOpen(false)
      setMessage('')
      void dialog.alert('Cảm ơn bạn đã gửi góp ý! Chúng tôi sẽ tiếp thu và hoàn thiện hơn.', {
        title: 'Đã gửi góp ý',
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không gửi được góp ý, thử lại sau.'
      void dialog.alert(msg, { title: 'Lỗi gửi góp ý' })
    } finally {
      setSending(false)
    }
  }

  return (
    <footer className="mt-24 overflow-hidden bg-[#f2f3f2]">
      {/* soft organic blob, not a hard divider */}
      <div className="pointer-events-none -mt-16 h-24 w-full">
        <svg viewBox="0 0 1200 100" preserveAspectRatio="none" className="h-full w-full">
          <path
            d="M0,64 C150,100 320,8 520,26 C720,44 860,92 1200,40 L1200,100 L0,100 Z"
            fill="#f2f3f2"
          />
        </svg>
      </div>

      <div className="mx-auto grid max-w-[1180px] grid-cols-2 gap-x-6 gap-y-7 px-5 pb-8 pt-2 sm:px-6 md:grid-cols-3 md:gap-10 md:pb-14 lg:grid-cols-[1.2fr_0.9fr_0.95fr_1.25fr_1.1fr]">
        <div className="col-span-2 md:col-span-3 lg:col-span-1">
          <div className="flex items-center gap-2.5">
            <Logo className="h-7 w-auto" />
          </div>
          <p className="mt-3.5 max-w-[32ch] text-[13px] leading-relaxed text-ink-3">
            Trợ lý soạn đề thi cho giáo viên. Soạn đề, xuất Word, làm đề tương tác và
            chấm điểm tự động.
          </p>
        </div>

        <FooterCol
          title="Khám phá"
          items={[
            { label: 'Soạn đề', to: '/soan-de' },
            { label: 'Đề thi cộng đồng', to: '/de-cong-dong' },
            { label: 'Đề của tôi', to: '/de-cua-toi' },
            { label: 'Kho tài liệu', to: '/kho-tai-lieu' },
          ]}
        />
        <FooterCol
          title="Công cụ"
          items={[
            { label: 'Chấm trắc nghiệm', to: '/cham-trac-nghiem' },
            { label: 'Làm đề tương tác', to: '/de-cong-dong' },
            { label: 'Xuất Word', to: '/soan-de' },
            { label: 'In đề A4', to: '/soan-de' },
          ]}
        />
        <FooterCol
          title="Chính sách"
          items={[
            { label: 'Điều khoản dịch vụ', to: '/dieu-khoan' },
            { label: 'Chính sách bảo mật', to: '/quyen-rieng-tu' },
            { label: 'Chính sách về giá', to: '/dieu-khoan#chinh-sach-gia' },
            { label: 'Chính sách thanh toán', to: '/dieu-khoan#chinh-sach-thanh-toan' },
            { label: 'Điều kiện cung cấp dịch vụ', to: '/dieu-khoan#dieu-kien-cung-cap-dich-vu' },
            { label: 'Chấm dứt dịch vụ và hoàn tiền', to: '/dieu-khoan#cham-dut-va-hoan-tien' },
            { label: 'Giải quyết khiếu nại', to: '/dieu-khoan#giai-quyet-khieu-nai' },
          ]}
        />
        <div className="col-span-2 md:col-span-1">
          <p className="eyebrow mb-3.5">Liên hệ</p>
          <ul className="space-y-2.5 text-[13px] text-ink-3">
            <li>
              <a href={`mailto:${CONTACT.email}`} className="break-all hover:text-ink hover:underline">{CONTACT.email}</a>
            </li>
            <li>
              <ContactLinks showEmail={false} />
            </li>
            <li>
              <button
                type="button"
                onClick={handleOpenFeedback}
                className="reveal flex items-center gap-1.5 font-medium text-clay hover:underline max-[359px]:min-h-9"
              >
                <MessageSquare className="size-3.5" />
                <span>Gửi góp ý</span>
              </button>
            </li>
            <li>
              <a
                href="https://online.gov.vn/nen-tang/5a846e84-ab8a-44ba-ab97-ab8f00056c05"
                target="_blank"
                rel="noopener noreferrer"
                data-tip="Đã xác nhận với Bộ Công Thương"
                className="-ml-[5px] block w-fit"
              >
                <img
                  src="https://fileserver.online.gov.vn/uploads/Resources/iconxacnhan/DaThongBao.png"
                  alt="Đã thông báo Bộ Công Thương"
                  height={44}
                  className="h-11 w-auto max-w-full object-contain"
                />
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-line/60">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:px-6 sm:py-5">
          <p className="text-[12px] text-ink-4">
            © 2026 đề rõ
            <span className="hidden sm:inline"> · Dành cho giáo viên Việt Nam</span>
          </p>
          <div className="flex items-center gap-2 text-[12px] font-medium text-ink-3">
            <Link to="/dieu-khoan" className="hover:text-ink hover:underline">Điều khoản</Link>
            <span aria-hidden="true" className="text-ink-4">·</span>
            <Link to="/quyen-rieng-tu" className="hover:text-ink hover:underline">Bảo mật</Link>
          </div>
        </div>
      </div>

      {feedbackOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-xs">
          <div
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[10px] border border-line bg-surface p-6 shadow-float anim-pop"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="size-4 text-clay" />
                <h3 className="font-display text-[16px] font-bold text-ink">Góp ý cho Đề Rõ</h3>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackOpen(false)}
                className="flex size-9 items-center justify-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
                aria-label="Đóng"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="mt-4 space-y-4 text-[13.5px]">
              <div>
                <label className="mb-1 block font-medium text-ink-2">
                  Email của bạn <span className="font-normal text-ink-4">(tùy chọn)</span>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={`${inputClass} w-full text-[13.5px]`}
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-ink-2">
                  Nội dung góp ý <span className="text-clay">*</span>
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Chia sẻ nhận xét, báo lỗi hoặc tính năng bạn mong muốn..."
                  className={`${inputClass} w-full resize-none py-2 text-[13.5px]`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setFeedbackOpen(false)} disabled={sending}>
                  Huỷ
                </Button>
                <Button type="submit" variant="clay" size="sm" disabled={sending}>
                  {sending ? 'Đang gửi…' : 'Gửi góp ý'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </footer>
  )
}

function FooterCol({
  title,
  items,
}: {
  title: string
  items: { label: string; to: string }[]
}) {
  return (
    <div>
      <p className="eyebrow mb-3.5">{title}</p>
      <ul className="space-y-2.5">
        {items.map((i) => (
          <li key={i.label}>
            <Link
              to={i.to}
              className="reveal text-[13px] font-medium text-ink-2 transition-colors hover:text-ink"
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
