import { useCallback, useEffect, useState } from 'react'
import {
  Ban,
  Check,
  Coins,
  Lock,
  Search,
  Unlock,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react'
import { TrashIcon } from '@/components/appIcons'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Spinner,
  inputClass,
} from '@/components/ui'
import { cn } from '@/lib/cn'
import { useDrawerExit } from './useDrawerExit'
import { Portal } from '@/components/Portal'
import { Pager } from '@/components/Pager'
import { Segmented } from '@/components/Segmented'
import { dialog } from '@/components/Dialog'
import { Avatar } from '@/components/Avatar'
import {
  banUser,
  clearQuota,
  clearSecurityFlag,
  deleteUser,
  getQuota,
  getStorage,
  setStorage,
  type UserStorage,
  grantCredits,
  listUsers,
  setQuota,
  unbanUser,
  type AdminMe,
  type AdminUser,
  type UserQuota,
  AdminError,
} from '@/lib/adminApi'
import { formatViDate, formatViDateTime, formatNumber, shortenId } from './adminUtils'
import { TOKENS_PER_POINT } from '@/lib/llm'
import { useWelcomePoints } from '@/lib/useWelcomePoints'

interface UsersPanelProps {
  me?: AdminMe
}

export function UsersPanel({ me: _me }: UsersPanelProps) {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null)
  const [pageSize, setPageSize] = useState<'15' | '30'>('15')
  const perPage = Number(pageSize)

  // Debounce tìm kiếm 400ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 400)
    return () => clearTimeout(timer)
  }, [search])

  // Tải danh sách người dùng
  const loadUsers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await listUsers({
        q: debouncedSearch.trim() || undefined,
        page,
        perPage,
      })
      setUsers(res.users)
      setTotal(res.total)
      // Cập nhật lại thông tin selectedUser nếu đang mở drawer
      if (selectedUser) {
        const updated = res.users.find((u) => u.id === selectedUser.id)
        if (updated) setSelectedUser(updated)
      }
    } catch (err: unknown) {
      console.error('Lỗi tải người dùng:', err)
      const msg = err instanceof Error ? err.message : 'Không thể tải danh sách người dùng'
      void dialog.alert(msg, { title: 'Lỗi nạp dữ liệu' })
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, page, perPage, selectedUser])

  useEffect(() => {
    void loadUsers()
  }, [debouncedSearch, page, perPage])

  const totalPages = Math.max(1, Math.ceil(total / perPage))

  return (
    <div className="space-y-6">
      {/* Tiêu đề & thanh tìm kiếm */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-ink">Quản lý người dùng</h1>
          <p className="text-[13.5px] text-ink-3">
            {total} người dùng
          </p>
        </div>

        {/* Ô tìm kiếm */}
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-4" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo email hoặc tên…"
            className={`${inputClass} pl-9 pr-9 text-[13.5px]`}
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-4 hover:bg-sunken hover:text-ink"
              aria-label="Xoá tìm kiếm"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Bảng người dùng */}
      <Card className="overflow-hidden border border-line shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-[13.5px]">
            <thead className="border-b border-line bg-sunken/80 text-[12px] font-semibold uppercase tracking-wider text-ink-3">
              <tr>
                <th className="px-4 py-3">Người dùng</th>
                <th className="px-4 py-3">Ngày tạo</th>
                <th className="px-4 py-3">Hoạt động gần nhất</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Quay lại</th>
                <th className="px-4 py-3 text-right">Số đề</th>
                <th className="px-4 py-3 text-right">Số slide</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Vai trò</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-2">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-ink-3">
                    <Spinner className="mr-2 text-ink-3" />
                    <span>Đang tải danh sách người dùng…</span>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12">
                    <EmptyState
                      icon={<Users className="size-6 text-ink-4" />}
                      title="Không tìm thấy người dùng"
                      description={
                        search
                          ? `Không có tài khoản nào khớp với từ khoá "${search}".`
                          : 'Chưa có người dùng nào trên hệ thống.'
                      }
                      action={
                        search ? (
                          <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                            Xoá bộ lọc
                          </Button>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isBanned = Boolean(u.bannedUntil && new Date(u.bannedUntil) > new Date())
                  const isSelected = selectedUser?.id === u.id

                  return (
                    <tr
                      key={u.id}
                      onClick={() => setSelectedUser(u)}
                      className={`cursor-pointer transition-colors hover:bg-sunken/50 ${
                        isSelected ? 'bg-sunken/70' : ''
                      }`}
                    >
                      {/* Email + tên */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <UserAvatarWithPresence user={u} className="size-8 text-[13px]" />
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate font-semibold text-ink">
                              {u.name || <span className="font-normal italic text-ink-3">Chưa đặt tên</span>}
                            </span>
                            <span className="truncate text-[12px] text-ink-3 hover:text-clay">{u.email}</span>
                          </div>
                        </div>
                      </td>

                      {/* Ngày tạo */}
                      <td className="tnum whitespace-nowrap px-4 py-3 text-ink-2">
                        {formatViDate(u.createdAt)}
                      </td>

                      {/* Hoạt động gần nhất */}
                      <td className="tnum whitespace-nowrap px-4 py-3 text-ink-2">
                        {u.lastActiveAt ? formatViDateTime(u.lastActiveAt) : 'Chưa ghi nhận'}
                      </td>

                      <td className="tnum whitespace-nowrap px-4 py-3 text-right font-medium text-ink-2">
                        {u.visits > 0 ? u.returnDays : '—'}
                        {u.returnRate != null && (
                          <span className="hidden text-ink-3 xl:inline"> · {Math.round(u.returnRate * 100)}%</span>
                        )}
                      </td>

                      {/* Số đề */}
                      <td className="tnum whitespace-nowrap px-4 py-3 text-right font-medium text-ink-2">
                        {u.docs}
                      </td>

                      {/* Số slide */}
                      <td className="tnum whitespace-nowrap px-4 py-3 text-right font-medium text-ink-2">
                        {u.decks}
                      </td>

                      {/* Trạng thái */}
                      <td className="whitespace-nowrap px-4 py-3">
                        {isBanned ? (
                          <Badge tone="clay">Đang khoá</Badge>
                        ) : (
                          <Badge tone="sage">Bình thường</Badge>
                        )}
                        {u.flag ? (
                          <Badge tone="honey" className="ml-1.5">
                            Theo dõi · lần {u.flag.strikes}
                          </Badge>
                        ) : null}
                      </td>

                      {/* Vai trò */}
                      <td className="whitespace-nowrap px-4 py-3">
                        {u.role === 'admin' ? (
                          <Badge tone="clay">Admin</Badge>
                        ) : u.role === 'moderator' ? (
                          <Badge tone="neutral">Kiểm duyệt</Badge>
                        ) : (
                          <span className="text-[13px] text-ink-4">Người dùng</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Phân trang */}
        {total > 15 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
            <Segmented
              label="S� d�ng m�i trang"
              value={pageSize}
              options={[{ key: '15', label: '15' }, { key: '30', label: '30' }]}
              onChange={(v) => {
                setPageSize(v)
                setPage(1)
              }}
            />
            {totalPages > 1 ? <Pager page={page} pages={totalPages} go={(p) => setPage(p)} /> : null}
          </div>
        ) : null}
      </Card>

      {/* Ngăn kéo chi tiết người dùng bên phải */}
      {selectedUser ? (
        <UserDetailDrawer
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          onReloadList={loadUsers}
          onDeleted={(id) => {
            setSelectedUser(null)
            setUsers((list) => list.filter((x) => x.id !== id))
            setTotal((t) => Math.max(0, t - 1))
            void loadUsers()
          }}
          onUserUpdated={(updated) => setSelectedUser(updated)}
        />
      ) : null}
    </div>
  )
}

// -------------------------------------------------------------
// Drawer: Chi tiết người dùng
// -------------------------------------------------------------

interface UserDetailDrawerProps {
  user: AdminUser
  onClose: () => void
  onReloadList: () => Promise<void>
  onDeleted: (id: string) => void
  onUserUpdated: (u: AdminUser) => void
}

const BAN_DURATIONS = [
  { key: '24', label: '1 ngày' },
  { key: '168', label: '7 ngày' },
  { key: '720', label: '30 ngày' },
  { key: 'inf', label: 'Vô thời hạn' },
] as const

function UserDetailDrawer({
  user,
  onClose,
  onReloadList,
  onDeleted,
  onUserUpdated,
}: UserDetailDrawerProps) {
  const [quota, setQuotaState] = useState<UserQuota | null>(null)
  const [quotaLoading, setQuotaLoading] = useState(true)
  const [quotaLimitInput, setQuotaLimitInput] = useState('')
  const [isUnlimited, setIsUnlimited] = useState(false)
  const [quotaNote, setQuotaNote] = useState('')
  const [savingQuota, setSavingQuota] = useState(false)

  // Cộng điểm AI
  const [grantModalOpen, setGrantModalOpen] = useState(false)

  // Khoá tài khoản
  const [banDuration, setBanDuration] = useState<'24' | '168' | '720' | 'inf'>('24')
  const [banReason, setBanReason] = useState('')
  const [banning, setBanning] = useState(false)

  // Xoá tài khoản
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('')
  const [deleting, setDeleting] = useState(false)

  // Thông báo nhanh trong drawer
  const [notice, setNotice] = useState<string | null>(null)

  const showNotice = (msg: string) => {
    setNotice(msg)
    setTimeout(() => setNotice(null), 3500)
  }

  const { close: handleClose, backdropClass, panelClass } = useDrawerExit(onClose)

  // Tải thông tin hạn mức
  const loadQuotaData = useCallback(async () => {
    setQuotaLoading(true)
    try {
      const q = await getQuota(user.id)
      setQuotaState(q)
      if (q.override) {
        if (q.override.monthlyTokens === null) {
          setIsUnlimited(true)
          setQuotaLimitInput('')
        } else {
          setIsUnlimited(false)
          setQuotaLimitInput(String(q.override.monthlyTokens / TOKENS_PER_POINT))
        }
        setQuotaNote(q.override.note || '')
      } else {
        setIsUnlimited(false)
        setQuotaLimitInput(String(q.defaultLimit / TOKENS_PER_POINT))
        setQuotaNote('')
      }
    } catch (err: unknown) {
      console.error('Lỗi tải hạn mức:', err)
    } finally {
      setQuotaLoading(false)
    }
  }, [user.id])

  useEffect(() => {
    void loadQuotaData()
    setDeleteConfirmEmail('')
    setBanReason('')
  }, [loadQuotaData])

  // Lưu hạn mức mới
  const handleSaveQuota = async () => {
    setSavingQuota(true)
    try {
      // ô nhập theo điểm, server lưu token
      const points = Number(quotaLimitInput)
      if (!isUnlimited && (quotaLimitInput.trim() === '' || isNaN(points) || points < 0)) {
        await dialog.alert('Vui lòng nhập hạn mức điểm hợp lệ (số lớn hơn hoặc bằng 0).')
        return
      }
      const monthlyTokens = isUnlimited ? null : Math.round(points * TOKENS_PER_POINT)
      await setQuota(user.id, monthlyTokens, quotaNote.trim())
      showNotice('Đã cập nhật hạn mức AI thành công.')
      await loadQuotaData()
      await onReloadList()
    } catch (err: unknown) {
      const msg = err instanceof AdminError || err instanceof Error ? err.message : 'Có lỗi khi cập nhật hạn mức'
      await dialog.alert(msg, { title: 'Lỗi' })
    } finally {
      setSavingQuota(false)
    }
  }

  // Bỏ hạn mức riêng, về mặc định
  const handleClearQuota = async () => {
    setSavingQuota(true)
    try {
      await clearQuota(user.id)
      showNotice('Đã đưa hạn mức AI về mặc định.')
      await loadQuotaData()
      await onReloadList()
    } catch (err: unknown) {
      const msg = err instanceof AdminError || err instanceof Error ? err.message : 'Có lỗi khi đặt lại hạn mức'
      await dialog.alert(msg, { title: 'Lỗi' })
    } finally {
      setSavingQuota(false)
    }
  }

  // Khoá tài khoản
  const isBanned = Boolean(user.bannedUntil && new Date(user.bannedUntil) > new Date())

  const handleBan = async () => {
    const durationLabel = BAN_DURATIONS.find((d) => d.key === banDuration)?.label ?? ''
    const confirmed = await dialog.confirm(
      `Khoá tài khoản ${user.email} trong thời gian ${durationLabel}?`,
      {
        title: 'Xác nhận khoá tài khoản',
        danger: true,
        confirmLabel: 'Khoá tài khoản',
      },
    )
    if (!confirmed) return

    setBanning(true)
    try {
      const hours =
        banDuration === '24'
          ? 24
          : banDuration === '168'
          ? 168
          : banDuration === '720'
          ? 720
          : undefined
      await banUser(user.id, { reason: banReason.trim(), hours })
      showNotice('Đã khoá tài khoản.')
      // Cập nhật trạng thái người dùng
      const newBannedUntil = new Date(
        Date.now() + (hours ? hours * 3600e3 : 100 * 365 * 864e5),
      ).toISOString()
      onUserUpdated({ ...user, bannedUntil: newBannedUntil })
      await onReloadList()
    } catch (err: unknown) {
      const msg = err instanceof AdminError || err instanceof Error ? err.message : 'Không thể khoá tài khoản'
      await dialog.alert(msg, { title: 'Lỗi' })
    } finally {
      setBanning(false)
    }
  }

  // Mở khoá tài khoản
  const [clearingFlag, setClearingFlag] = useState(false)
  const handleClearFlag = async () => {
    const ok = await dialog.confirm('Xoá số lần vi phạm của tài khoản này? Lần vi phạm sau sẽ tính lại từ đầu. Việc này không tự mở khoá tài khoản.', {
      title: 'Gỡ cờ theo dõi',
      confirmLabel: 'Gỡ cờ',
    })
    if (!ok) return
    setClearingFlag(true)
    try {
      await clearSecurityFlag(user.id)
      onUserUpdated({ ...user, flag: null })
      showNotice('Đã gỡ cờ theo dõi.')
      await onReloadList()
    } catch (err: unknown) {
      await dialog.alert(err instanceof Error ? err.message : 'Không gỡ được cờ.', { title: 'Lỗi' })
    } finally {
      setClearingFlag(false)
    }
  }

  const handleUnban = async () => {
    const confirmed = await dialog.confirm(`Mở khoá tài khoản ${user.email}?`, {
      title: 'Mở khoá tài khoản',
      confirmLabel: 'Mở khoá',
    })
    if (!confirmed) return

    setBanning(true)
    try {
      await unbanUser(user.id)
      showNotice('Đã mở khoá tài khoản.')
      onUserUpdated({ ...user, bannedUntil: null })
      await onReloadList()
    } catch (err: unknown) {
      const msg = err instanceof AdminError || err instanceof Error ? err.message : 'Không thể mở khoá tài khoản'
      await dialog.alert(msg, { title: 'Lỗi' })
    } finally {
      setBanning(false)
    }
  }

  // Xoá tài khoản
  const handleDeleteUser = async () => {
    if (deleteConfirmEmail.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      return
    }
    const confirmed = await dialog.confirm(
      `Xoá vĩnh viễn tài khoản ${user.email}? Toàn bộ đề đã đồng bộ và tài liệu sẽ bị xoá vĩnh viễn và không thể hoàn tác!`,
      {
        title: 'Xác nhận xoá vĩnh viễn tài khoản',
        danger: true,
        confirmLabel: 'Xoá vĩnh viễn',
      },
    )
    if (!confirmed) return

    setDeleting(true)
    try {
      await deleteUser(user.id, deleteConfirmEmail)
      onDeleted(user.id)
      void dialog.alert(`Đã xoá vĩnh viễn tài khoản ${user.email}.`, { title: 'Đã xoá' })
    } catch (err: unknown) {
      const msg = err instanceof AdminError || err instanceof Error ? err.message : 'Không thể xoá tài khoản'
      await dialog.alert(msg, { title: 'Lỗi' })
    } finally {
      setDeleting(false)
    }
  }

  // Điểm AI còn lại — cùng công thức người dùng thấy ở Hồ sơ / khung AI (server/aiQuota.ts):
  // (hạn mức tháng + điểm cộng − đã dùng tháng này) / 1.000 token
  const limitValue = quota?.override ? quota.override.monthlyTokens : quota?.defaultLimit ?? 0
  const usedValue = quota?.usedThisMonth ?? user.tokensThisMonth
  const creditsValue = quota?.credits ?? 0
  const toPoints = (tokens: number) => Math.floor(tokens / TOKENS_PER_POINT)
  const pointsLeft = limitValue === null ? null : Math.max(0, toPoints(limitValue + creditsValue - usedValue))
  // thanh so với quà chào mừng, giống Hồ sơ
  const welcome = useWelcomePoints()
  const pct = pointsLeft === null ? 100 : Math.min(100, Math.round((pointsLeft / Math.max(welcome, pointsLeft, 1)) * 100))

  return (
    <Portal>
      {/* Lớp nền mờ */}
      <div
        className={cn('fixed inset-0 z-40 bg-ink/40 backdrop-blur-xs', backdropClass)}
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Ngăn kéo trượt từ phải sang */}
      <aside
        className={cn('fixed inset-y-0 right-0 z-50 flex w-full max-w-full flex-col border-l border-line bg-surface shadow-2xl sm:w-[480px]', panelClass)}
        role="dialog"
        aria-label="Chi tiết người dùng"
      >
        {/* Header ngăn kéo */}
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatarWithPresence user={user} className="size-10 text-[15px]" />
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-bold text-ink">
                {user.name || 'Người dùng'}
              </h2>
              <p className="truncate text-[12.5px] text-ink-3">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="shrink-0 rounded-[6px] p-1.5 text-ink-3 hover:bg-sunken hover:text-ink"
            aria-label="Đóng ngăn"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Thông báo nhanh nếu có */}
        {notice ? (
          <div className="flex items-center gap-2 bg-sage-soft px-4 py-2.5 text-[13px] font-medium text-sage sm:px-6">
            <Check className="size-4 shrink-0" />
            <span>{notice}</span>
          </div>
        ) : null}

        {/* Nội dung cuộn được */}
        <div className="flex-1 space-y-6 overflow-y-auto p-4 text-[13.5px] sm:p-6">
          {/* 1. Thông tin tài khoản */}
          <section className="space-y-3">
            <h3 className="text-[12px] font-bold uppercase tracking-wider text-ink-3">
              Thông tin chung
            </h3>
            <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-line-2 bg-sunken/40 p-4">
              <div>
                <span className="block text-[12px] text-ink-3">Mã định danh (ID)</span>
                <span className="font-mono text-[11.5px] text-ink-2" data-tip={user.id}>
                  {shortenId(user.id)}…
                </span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Vai trò</span>
                <span className="font-medium text-ink">
                  {user.role === 'admin'
                    ? 'Quản trị viên'
                    : user.role === 'moderator'
                    ? 'Kiểm duyệt viên'
                    : 'Người dùng'}
                </span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Ngày tạo</span>
                <span className="font-medium text-ink">{formatViDateTime(user.createdAt)}</span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Hoạt động gần nhất</span>
                <span className="font-medium text-ink">
                  {user.lastActiveAt ? formatViDateTime(user.lastActiveAt) : 'Chưa ghi nhận'}
                </span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Số lần quay lại</span>
                <span className="tnum font-medium text-ink">
                  {user.visits > 0 ? `${user.returnDays} (${user.visits} phiên)` : '—'}
                </span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Tỉ lệ quay lại</span>
                <span className="tnum font-medium text-ink">
                  {user.returnRate == null ? '—' : `${Math.round(user.returnRate * 100)}%`}
                </span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Số đề đã soạn</span>
                <span className="tnum font-medium text-ink">{user.docs} đề</span>
              </div>
              <div>
                <span className="block text-[12px] text-ink-3">Số bài slide</span>
                <span className="tnum font-medium text-ink">{user.decks} slide</span>
              </div>
              <div className="col-span-2">
                <span className="block text-[12px] text-ink-3">Trạng thái</span>
                <div className="mt-1">
                  {isBanned ? (
                    <Badge tone="clay">Đang khoá đến {formatViDateTime(user.bannedUntil)}</Badge>
                  ) : (
                    <Badge tone="sage">Bình thường</Badge>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Hạn mức AI */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-ink-3">
                Hạn mức AI
              </h3>
              {quota?.override ? (
                <Badge tone="honey">Đang có hạn mức riêng</Badge>
              ) : null}
            </div>

            {quotaLoading ? (
              <div className="flex items-center justify-center py-6 text-ink-3">
                <Spinner className="mr-2" />
                <span>Đang tải hạn mức…</span>
              </div>
            ) : (
              <div className="space-y-4 rounded-[8px] border border-line-2 bg-sunken/40 p-4">
                {/* Thanh tiến độ */}
                <div>
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-ink-2">Điểm AI còn lại:</span>
                    <span className="tnum font-semibold text-ink">
                      {pointsLeft === null ? 'Không giới hạn' : `${formatNumber(pointsLeft)} điểm`}
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-sunken">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        pointsLeft !== null && pointsLeft < 20 ? 'bg-clay' : 'bg-sage'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {quota?.emptyDay != null && (
                    <div className="mt-2 flex items-center justify-between text-[13px]">
                      <span className="text-ink-2">Lượt miễn điểm 24 giờ:</span>
                      <span className={cn('tnum font-semibold', quota.freeEmpty != null && quota.emptyDay >= quota.freeEmpty ? 'text-clay' : 'text-ink')}>
                        {quota.emptyDay}{quota.freeEmpty != null ? ` / ${quota.freeEmpty}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Form chỉnh hạn mức */}
                <div className="space-y-3 border-t border-line-2 pt-3">
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-ink-2">
                      Hạn mức tháng (điểm)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="number"
                        disabled={isUnlimited}
                        value={isUnlimited ? '' : quotaLimitInput}
                        onChange={(e) => setQuotaLimitInput(e.target.value)}
                        placeholder={isUnlimited ? 'Không giới hạn' : 'Ví dụ: 300'}
                        className={`${inputClass} min-w-0 flex-1 text-[13.5px]`}
                      />
                      <Button
                        type="button"
                        variant={isUnlimited ? 'primary' : 'outline'}
                        size="sm"
                        onClick={() => setIsUnlimited(!isUnlimited)}
                        className="shrink-0"
                      >
                        Không giới hạn
                      </Button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-ink-2">
                      Ghi chú
                    </label>
                    <input
                      type="text"
                      value={quotaNote}
                      onChange={(e) => setQuotaNote(e.target.value)}
                      placeholder="Lý do điều chỉnh hạn mức…"
                      className={`${inputClass} text-[13.5px]`}
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleSaveQuota}
                      disabled={savingQuota}
                    >
                      {savingQuota ? 'Đang lưu…' : 'Lưu'}
                    </Button>
                    {quota?.override ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleClearQuota}
                        disabled={savingQuota}
                      >
                        Về mặc định
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </section>

          <StorageSection userId={user.id} onSaved={showNotice} />

          {/* 3. Cộng điểm AI */}
          <section className="space-y-3">
            <h3 className="text-[12px] font-bold uppercase tracking-wider text-ink-3">
              Cộng điểm AI
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-line-2 bg-sunken/40 p-3.5 sm:p-4">
              <div>
                <span className="block text-[12.5px] text-ink-3">Điểm cộng còn lại</span>
                <span className="tnum font-display text-[22px] font-bold text-ink">
                  {formatNumber(toPoints(quota?.credits ?? 0))}
                  <span className="text-[13px] font-normal text-ink-3"> điểm</span>
                </span>
                {quota?.welcomePending && <span className="mt-0.5 block text-[12px] text-ink-3">Chưa dùng AI, sẽ nhận ở lượt đầu</span>}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setGrantModalOpen(true)}
              >
                <Coins className="size-4" />
                <span>Cộng điểm</span>
              </Button>
            </div>
          </section>

          {/* Cờ theo dõi bảo mật */}
          {user.flag ? (
            <section className="space-y-3">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-ink-3">Cờ theo dõi</h3>
              <div className="space-y-2 rounded-[8px] border border-honey/40 bg-honey-soft p-4 text-[13px] text-ink-2">
                <p className="flex items-start gap-2 font-semibold text-ink">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-honey" />
                  Đã cố gọi API quản trị {user.flag.strikes} lần khi không có quyền
                </p>
                <p>
                  Lần gần nhất: {formatViDateTime(user.flag.lastAt)}
                  {user.flag.lastAction ? ` · thao tác ${user.flag.lastAction}` : ''}
                  {user.flag.lastIp ? ` · IP ${user.flag.lastIp}` : ''}
                </p>
                <Button variant="outline" size="sm" onClick={handleClearFlag} disabled={clearingFlag}>
                  {clearingFlag ? 'Đang gỡ…' : 'Gỡ cờ theo dõi'}
                </Button>
              </div>
            </section>
          ) : null}

          {/* 4. Khoá tài khoản (không hiện với admin) */}
          {user.role !== 'admin' ? (
            <section className="space-y-3">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-ink-3">
                Khoá tài khoản
              </h3>
              <div className="space-y-3 rounded-[8px] border border-line-2 bg-sunken/40 p-3.5 sm:p-4">
                {isBanned ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-[13px] text-clay">
                      <Lock className="size-4" />
                      <span>
                        Tài khoản đang bị khoá đến: <strong>{formatViDateTime(user.bannedUntil)}</strong>
                      </span>
                    </div>
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={handleUnban}
                      disabled={banning}
                    >
                      <Unlock className="size-4" />
                      <span>{banning ? 'Đang mở khoá…' : 'Mở khoá tài khoản'}</span>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <span className="mb-1.5 block text-[12.5px] font-medium text-ink-2">
                        Thời hạn khoá
                      </span>
                      <Segmented
                        value={banDuration}
                        options={[...BAN_DURATIONS]}
                        onChange={(v) => setBanDuration(v as typeof banDuration)}
                        label="Thời hạn khoá"
                        className="w-full [&>button]:flex-auto [&>button]:justify-center [&>button]:px-2 [&>button]:text-[12.5px] sm:[&>button]:px-3.5 sm:[&>button]:text-[13.5px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12.5px] font-medium text-ink-2">
                        Lý do khoá
                      </label>
                      <input
                        type="text"
                        value={banReason}
                        onChange={(e) => setBanReason(e.target.value)}
                        placeholder="Lý do vi phạm, gian lận…"
                        className={`${inputClass} text-[13.5px]`}
                      />
                    </div>
                    <Button
                      variant="clay"
                      size="sm"
                      onClick={handleBan}
                      disabled={banning}
                    >
                      <Ban className="size-4" />
                      <span>{banning ? 'Đang khoá…' : 'Khoá tài khoản'}</span>
                    </Button>
                  </div>
                )}
              </div>
            </section>
          ) : null}

          {/* 5. Vùng đỏ: Xoá tài khoản (không hiện với admin) */}
          {user.role !== 'admin' ? (
            <section className="space-y-3 pt-2">
              <div className="rounded-[8px] border border-clay/30 bg-clay-soft/40 p-4">
                <div className="flex items-center gap-2 font-bold text-clay">
                  <TrashIcon className="size-4.5" />
                  <span>Vùng nguy hiểm: Xoá tài khoản</span>
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">
                  Xoá vĩnh viễn tài khoản, đề đã đồng bộ và tài liệu của người này. Đề đã đăng lên
                  cộng đồng vẫn giữ lại. Không hoàn tác được.
                </p>

                <div className="mt-3">
                  <label className="mb-1 block text-[12px] font-medium text-ink-2">
                    Gõ lại email <strong className="text-ink">{user.email}</strong> để xác nhận:
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmEmail}
                    onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                    placeholder={user.email}
                    className={`${inputClass} text-[13px]`}
                  />
                </div>

                <div className="mt-3">
                  <Button
                    variant="clay"
                    size="sm"
                    disabled={
                      deleteConfirmEmail.trim().toLowerCase() !== user.email.trim().toLowerCase() ||
                      deleting
                    }
                    onClick={handleDeleteUser}
                  >
                    <TrashIcon className="size-4" />
                    <span>{deleting ? 'Đang xoá…' : 'Xoá vĩnh viễn tài khoản'}</span>
                  </Button>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </aside>

      {/* Modal cộng điểm AI */}
      {grantModalOpen ? (
        <GrantCreditsModal
          user={user}
          currentCredits={quota?.credits ?? 0}
          onClose={() => setGrantModalOpen(false)}
          onSuccess={async (newBalance) => {
            if (quota) setQuotaState({ ...quota, credits: newBalance })
            showNotice(`Đã cộng điểm thành công! Số dư mới: ${formatNumber(Math.floor(newBalance / TOKENS_PER_POINT))} điểm.`)
            await onReloadList()
          }}
        />
      ) : null}
    </Portal>
  )
}

// -------------------------------------------------------------
// Modal: Cộng điểm AI
// -------------------------------------------------------------

function GrantCreditsModal({
  user,
  currentCredits,
  onClose,
  onSuccess,
}: {
  user: AdminUser
  currentCredits: number
  onClose: () => void
  onSuccess: (newBalance: number) => Promise<void>
}) {
  const [pointsInput, setPointsInput] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resultBalance, setResultBalance] = useState<number | null>(null)

  // admin nhập điểm, server nhận token (giới hạn server: 1e8 token = 100.000 điểm)
  const numPoints = Number(pointsInput)
  const isValid = Number.isInteger(numPoints) && numPoints > 0 && numPoints <= 100_000
  const numTokens = numPoints * TOKENS_PER_POINT
  const pts = (tokens: number) => formatNumber(Math.floor(tokens / TOKENS_PER_POINT))

  const handleGrant = async () => {
    if (!isValid) return
    setSubmitting(true)
    try {
      const res = await grantCredits(user.id, numTokens, note.trim())
      setResultBalance(res.balance)
      await onSuccess(res.balance)
    } catch (err: unknown) {
      const msg = err instanceof AdminError || err instanceof Error ? err.message : 'Lỗi cộng điểm'
      await dialog.alert(msg, { title: 'Lỗi' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="anim-pop w-full max-w-md rounded-[8px] border border-line bg-surface p-4 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <Coins className="size-5 text-clay" />
            <h3 className="text-[17px] font-bold text-ink">Cộng điểm AI</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[6px] p-1 text-ink-4 hover:bg-sunken hover:text-ink"
          >
            <X className="size-4.5" />
          </button>
        </div>

        <div className="space-y-4 py-4 text-[13.5px]">
          <p className="text-ink-2">
            Tài khoản: <strong>{user.email}</strong>
          </p>

          <div className="rounded-[6px] bg-sunken/60 p-3 text-[13px]">
            <span className="text-ink-3">Số dư điểm hiện có: </span>
            <strong className="text-ink">{pts(currentCredits)} điểm</strong>
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-ink-2">
              Số điểm cộng thêm
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={pointsInput}
              onChange={(e) => setPointsInput(e.target.value)}
              placeholder="Ví dụ: 50"
              className={`${inputClass} text-[13.5px]`}
              autoFocus
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-ink-2">
              Ghi chú
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Lý do cộng điểm (khuyến mại, hỗ trợ…)"
              className={`${inputClass} text-[13.5px]`}
            />
          </div>

          {resultBalance !== null ? (
            <div className="flex items-center gap-2 rounded-[6px] bg-sage-soft p-3 text-[13px] font-medium text-sage">
              <Check className="size-4 shrink-0" />
              <span>Đã cộng thành công! Số dư mới: {pts(resultBalance)} điểm.</span>
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            {resultBalance !== null ? 'Đóng' : 'Huỷ'}
          </Button>
          {resultBalance === null ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!isValid || submitting}
              onClick={handleGrant}
            >
              {submitting ? 'Đang cộng…' : 'Cộng điểm'}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export default UsersPanel

/** Ảnh đại diện người dùng; chưa có ảnh hoặc ảnh lỗi thì hiện chữ cái đầu. */
function UserAvatar({ user, className }: { user: AdminUser; className?: string }) {
  return <Avatar src={user.avatar} name={user.name || user.email} className={className} />
}

function UserAvatarWithPresence({ user, className }: { user: AdminUser; className?: string }) {
  return (
    <span className="relative inline-flex shrink-0">
      <UserAvatar user={user} className={className} />
      {user.online && (
        <span
          className="absolute right-0 bottom-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
          data-tip="Đang online"
          role="img"
          aria-label="Đang online"
        />
      )}
    </span>
  )
}

const MB = 1024 * 1024

/** Dung lượng lưu trữ (đồng bộ + tài liệu): mặc định 10 MB, nâng riêng qua user_quota */
function StorageSection({ userId, onSaved }: { userId: string; onSaved: (msg: string) => void }) {
  const [data, setData] = useState<UserStorage | null>(null)
  const [mb, setMb] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const d = await getStorage(userId)
      setData(d)
      setMb(String(Math.round((d.override?.maxBytes ?? d.defaultBytes) / MB)))
      setNote(d.override?.note ?? '')
    } catch (err) {
      console.error('Lỗi tải dung lượng:', err)
    }
  }, [userId])

  useEffect(() => {
    setData(null)
    void load()
  }, [load])

  const save = async (maxBytes: number | null) => {
    setSaving(true)
    try {
      await setStorage(userId, maxBytes, note.trim())
      onSaved(maxBytes === null ? 'Đã đưa dung lượng về mặc định.' : 'Đã cập nhật dung lượng lưu trữ.')
      await load()
    } catch (err: unknown) {
      await dialog.alert(err instanceof Error ? err.message : 'Không lưu được dung lượng.', { title: 'Lỗi' })
    } finally {
      setSaving(false)
    }
  }

  const onSave = () => {
    const n = Number(mb)
    if (!Number.isFinite(n) || n < 1 || n > 1024) return void dialog.alert('Nhập dung lượng từ 1 đến 1024 MB.')
    void save(Math.round(n * MB))
  }

  const max = data ? (data.override?.maxBytes ?? data.defaultBytes) : 0
  const pct = data?.used != null && max ? Math.min(100, Math.round((data.used / max) * 100)) : 0

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[12px] font-bold uppercase tracking-wider text-ink-3">Dung lượng lưu trữ</h3>
        {data?.override ? <Badge tone="honey">Đang có mức riêng</Badge> : null}
      </div>
      {!data ? (
        <div className="flex items-center justify-center py-6 text-ink-3">
          <Spinner className="mr-2" />
          <span>Đang tải dung lượng…</span>
        </div>
      ) : (
        <div className="space-y-4 rounded-[8px] border border-line-2 bg-sunken/40 p-4">
          <div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-ink-2">Đã dùng:</span>
              <span className="tnum font-semibold text-ink">
                {data.used == null ? '—' : (data.used / MB).toFixed(1)} / {(max / MB).toFixed(0)} MB
              </span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-sunken">
              <div className={`h-full rounded-full transition-all duration-500 ${pct > 90 ? 'bg-clay' : 'bg-sage'}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
          <div className="space-y-3 border-t border-line-2 pt-3">
            <div>
              <label className="mb-1 block text-[12.5px] font-medium text-ink-2">Mức tối đa (MB)</label>
              <input type="number" min={1} max={1024} value={mb} onChange={(e) => setMb(e.target.value)} className={`${inputClass} text-[13.5px]`} />
            </div>
            <div>
              <label className="mb-1 block text-[12.5px] font-medium text-ink-2">Ghi chú</label>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lý do nâng dung lượng…" className={`${inputClass} text-[13.5px]`} />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Button variant="primary" size="sm" onClick={onSave} disabled={saving}>
                {saving ? 'Đang lưu…' : 'Lưu'}
              </Button>
              {data.override ? (
                <Button variant="outline" size="sm" onClick={() => void save(null)} disabled={saving}>
                  Về mặc định
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
