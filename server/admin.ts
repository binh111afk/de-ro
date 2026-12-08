/**
 * API trang Admin: một endpoint `/api/admin` (Vercel Hobby giới hạn số function), POST {action, ...}.
 * - Quyền đọc từ bảng `user_roles` (chỉ service role đọc được). Ẩn nút ở giao diện KHÔNG phải bảo mật:
 *   mọi action đều qua `requireAdmin` ở đây.
 * - Thao tác thay đổi dữ liệu ghi một dòng vào `admin_audit`.
 * - Tài khoản: Supabase Auth Admin API (`/auth/v1/admin/users`), cần SUPABASE_SERVICE_ROLE_KEY.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { clientIp, forgetBan, guard, isLocal, userFromToken } from './guard.js'
import { MONTHLY_LIMIT, resetWelcomeCache, welcomeTokens } from './aiQuota.js'
import { json, readBody, safeError } from './http.js'
import { deleteR2Object, pingR2, r2DocKeyFromUrl, r2Info } from './r2.js'
import { listProviders, pingProviders } from './llmProxy.js'
import { assertSafeEndpoint } from './urlGuard.js'
import { encryptKey, hasAiSecret, isAllowedEndpoint, resetAiOverrides } from './aiSettings.js'
import { EMPTY_FREE_PER_DAY, FREE_FAIL_FILTER, _resetOpsCache } from './ops.js'
import { readDbMetrics } from './dbMetrics.js'
import { readExamPages, VisionInputError } from './bankVision.js'
import { CONTENT_ACTIONS } from './adminContent.js'
import { BANK_ACTIONS } from './adminBank.js'
import { STATS_ACTIONS } from './adminStats.js'
import { AI_MARGIN_ACTIONS } from './adminAiMargin.js'
import { PAYMENT_ACTIONS } from './adminPayments.js'
import { AI_FEEDBACK_ACTIONS } from './adminAiFeedback.js'
import { handleMuseStats, isMuseStatsRequest } from './adminMuseStats.js'
import { presenceReturnStats, type PresenceReturnRow } from './presenceReturnStats.js'

const MODEL_NAME = /^[\w.:/-]+$/

export type Role = 'admin' | 'moderator'

export type Supa = { base: string; headers: Record<string, string> }

function supa(): Supa | null {
  const base = (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/+$/, '')
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  return base && key ? { base, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } } : null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const month = () => new Date().toISOString().slice(0, 7)

/** quyền theo user id, nhớ 60 giây (đổi quyền có hiệu lực sau tối đa 1 phút) */
const roleCache = new Map<string, { role: Role | null; until: number }>()

export async function roleOf(s: Supa, userId: string): Promise<Role | null> {
  const hit = roleCache.get(userId)
  if (hit && hit.until > Date.now()) return hit.role
  const r = await fetch(`${s.base}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(userId)}&select=role`, { headers: s.headers })
  if (!r.ok) throw new Error(`Không đọc được quyền (${r.status})`)
  const role = (((await r.json()) as Array<{ role: Role }>)[0]?.role ?? null) as Role | null
  if (roleCache.size > 1000) roleCache.clear()
  roleCache.set(userId, { role, until: Date.now() + 60_000 })
  return role
}

/** test gọi để xoá cache giữa các ca */
export const _resetRoleCache = () => roleCache.clear()

export type AdminCtx = { s: Supa; userId: string; role: Role }

/**
 * Người gọi phải đăng nhập và có quyền `need` (admin làm được mọi việc của moderator).
 * Sai → trả 401/403 và null. Không nói rõ lý do để khỏi lộ thông tin.
 */
export async function requireAdmin(req: IncomingMessage, res: ServerResponse, need: Role = 'admin', action?: string): Promise<AdminCtx | null> {
  const s = supa()
  if (!s) {
    json(res, 503, { error: 'Máy chủ chưa cấu hình.' })
    return null
  }
  const userId = await userFromToken(req)
  if (!userId) {
    json(res, 401, { error: 'Cần đăng nhập.' })
    return null
  }
  // hỏi trạng thái khoá song song với quyền (bớt một lượt chờ Supabase); null = không hỏi được
  const bannedP = isBanned(s, userId).catch(() => null)
  let role: Role | null
  try {
    role = await roleOf(s, userId)
  } catch {
    json(res, 503, { error: 'Không kiểm tra được quyền, thử lại sau.' })
    return null
  }
  if (!role || (need === 'admin' && role !== 'admin')) {
    // `me` là câu hỏi hợp lệ (trang Hồ sơ, /admin gọi cho mọi người); moderator thiếu quyền chỉ bị từ chối
    const warned = !role && action && action !== 'me' ? await strikeIntruder(s, userId, action, clientIp(req)) : null
    json(res, 403, { error: warned ?? 'Không có quyền.' })
    return null
  }
  // tài khoản đang bị khoá thì token cũ còn hạn cũng không dùng quyền quản trị được (kể cả tự gỡ khoá)
  const banned = await bannedP
  if (banned === null) {
    json(res, 503, { error: 'Không kiểm tra được quyền, thử lại sau.' })
    return null
  }
  if (banned) {
    json(res, 403, { error: 'Tài khoản đang bị khoá.' })
    return null
  }
  return { s, userId, role }
}

/**
 * Hỏi thật mỗi request admin, KHÔNG nhớ: lượng request admin rất ít, còn nhớ 60 s thì admin vừa bị khoá
 * vẫn dùng quyền thêm một phút (mỗi instance Vercel một bộ nhớ, ban/unban không xoá được hết).
 */
async function isBanned(s: Supa, userId: string): Promise<boolean> {
  const r = await fetch(`${s.base}/auth/v1/admin/users/${encodeURIComponent(userId)}`, { headers: s.headers })
  if (!r.ok) throw new Error(`auth ${r.status}`)
  const u = (await r.json()) as { banned_until?: string | null }
  return !!u.banned_until && new Date(u.banned_until).getTime() > Date.now()
}

/**
 * Tài khoản không có vai trò nhưng gọi action admin (giao diện không bao giờ gọi vậy, chỉ có thể là gọi tay):
 * lần 1 khoá 3 ngày + gắn cờ, lần 2 khoá vĩnh viễn. Trả thông báo cho người gọi; lỗi hạ tầng thì không phạt (null).
 */
async function strikeIntruder(s: Supa, userId: string, action: string, ip: string): Promise<string | null> {
  try {
    // đọc lại quyền, không tin cache: vừa được cấp quyền thì không được phạt nhầm
    roleCache.delete(userId)
    if (await roleOf(s, userId)) return null
    const r = await fetch(`${s.base}/rest/v1/rpc/record_security_strike`, {
      method: 'POST',
      headers: s.headers,
      body: JSON.stringify({ p_user: userId, p_action: action, p_ip: ip }),
    })
    if (!r.ok) return null
    const row = ((await r.json()) as Array<{ strikes: number; is_new: boolean }>)[0]
    if (!row) return null
    const permanent = row.strikes >= 2
    const message = permanent
      ? 'Tài khoản đã bị khoá vĩnh viễn do cố truy cập trái phép vào khu vực quản trị.'
      : 'Tài khoản đã bị khoá 3 ngày và bị gắn cờ theo dõi do cố truy cập trái phép vào khu vực quản trị.'
    if (!row.is_new) return message
    const ban = await fetch(`${s.base}/auth/v1/admin/users/${userId}`, {
      method: 'PUT',
      headers: s.headers,
      body: JSON.stringify({ ban_duration: permanent ? '876000h' : '72h' }),
    })
    if (!ban.ok) {
      // khoá thất bại thì trả lại lần vi phạm, để lần gọi sau còn xử lý được
      await fetch(`${s.base}/rest/v1/security_flags?user_id=eq.${userId}`, {
        method: 'PATCH',
        headers: { ...s.headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ strikes: row.strikes - 1, locked_until: null }),
      })
      return null
    }
    await fetch(`${s.base}/rest/v1/admin_audit`, {
      method: 'POST',
      headers: { ...s.headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ admin_id: null, action: 'security.strike', target: userId, detail: { strikes: row.strikes, action, ip, lock: permanent ? 'vĩnh viễn' : '3 ngày' } }),
    })
    return message
  } catch {
    return null
  }
}

export async function audit(ctx: AdminCtx, action: string, target: string, detail: Record<string, unknown> = {}): Promise<void> {
  await fetch(`${ctx.s.base}/rest/v1/admin_audit`, {
    method: 'POST',
    headers: { ...ctx.s.headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ admin_id: ctx.userId, action, target, detail }),
  }).catch(() => {})
}

export class HttpError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message)
  }
}

export async function call<T>(s: Supa, path: string, init: RequestInit = {}): Promise<{ data: T; res: Response }> {
  const res = await fetch(`${s.base}${path}`, { ...init, headers: { ...s.headers, ...(init.headers as Record<string, string>) } })
  const text = await res.text()
  if (!res.ok) throw new HttpError(502, `Supabase trả lỗi ${res.status}: ${text.slice(0, 200)}`)
  return { data: (text ? JSON.parse(text) : null) as T, res }
}

interface AuthUser {
  id: string
  email?: string
  created_at: string
  last_sign_in_at?: string | null
  banned_until?: string | null
  user_metadata?: { display_name?: string; avatar_url?: string; full_name?: string; name?: string }
}

type FlagRow = { user_id: string; strikes: number; last_at: string; last_action: string | null; last_ip: string | null }

export function adminDisplayName(u: AuthUser): string {
  return u.user_metadata?.display_name || u.user_metadata?.full_name || u.user_metadata?.name || ''
}

/** Dòng người dùng trả cho giao diện; giữ khớp `AdminUser` trong src/lib/adminApi.ts */
function toRow(u: AuthUser, st?: { docs: number; decks: number; tokens: number; role: Role | null }, flag?: FlagRow) {
  const banned = !!u.banned_until && new Date(u.banned_until).getTime() > Date.now()
  return {
    id: u.id,
    email: u.email ?? '',
    // app lưu ở display_name / avatar_url (src/lib/auth.ts); full_name/name là của đăng nhập bên ngoài
    name: adminDisplayName(u),
    avatar: u.user_metadata?.avatar_url || null,
    createdAt: u.created_at,
    lastActiveAt: u.last_sign_in_at ?? null,
    bannedUntil: banned ? u.banned_until! : null,
    role: st?.role ?? null,
    docs: Number(st?.docs ?? 0),
    decks: Number(st?.decks ?? 0),
    tokensThisMonth: Number(st?.tokens ?? 0),
    flag: flag ? { strikes: flag.strikes, lastAt: flag.last_at, lastAction: flag.last_action, lastIp: flag.last_ip } : null,
  }
}

export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const needUser = (v: unknown) => {
  if (typeof v !== 'string' || !UUID.test(v)) throw new HttpError(400, 'Thiếu hoặc sai mã người dùng.')
  return v
}

export async function getUser(s: Supa, id: string): Promise<AuthUser> {
  return (await call<AuthUser>(s, `/auth/v1/admin/users/${id}`)).data
}

/**
 * Không cho admin tự thao tác trên mình (khoá, xoá, tự nâng hạn mức...) và không đụng tới tài khoản admin
 * khác. Lượt bị từ chối cũng ghi nhật ký (`<action>.denied`). Khôi phục admin bị khoá: làm bằng SQL /
 * dashboard Supabase (gỡ `banned_until`), cố ý không mở đường trong app.
 */
export async function protectTarget(ctx: AdminCtx, id: string, action: string) {
  const why =
    id === ctx.userId ? 'Không thao tác trên chính tài khoản của bạn.' : (await roleOf(ctx.s, id)) === 'admin' ? 'Không thao tác trên tài khoản admin khác.' : null
  if (!why) return
  await audit(ctx, `${action}.denied`, id, { reason: why }).catch(() => {})
  throw new HttpError(400, why)
}

export type Body = Record<string, unknown>
export type Handler = (ctx: AdminCtx, b: Body) => Promise<unknown>
export type ActionMap = Record<string, { need: Role; run: Handler }>

export async function readAdminUsers(s: Supa, page: number, perPage: number, q: string) {
  const qs = new URLSearchParams({ page: String(page), per_page: String(perPage) })
  if (q) qs.set('filter', q)
  const { data, res } = await call<{ users: AuthUser[]; total?: number }>(s, `/auth/v1/admin/users?${qs}`)
  const users = data.users ?? []
  const total = Number(res.headers.get('x-total-count') ?? data.total ?? users.length)
  return { users, total }
}

export function readAdminUserStats(s: Supa, ids: string[]) {
  return call<Array<{ user_id: string; docs: number; decks: number; tokens: number; role: Role | null }>>(s, '/rest/v1/rpc/admin_user_stats', {
    method: 'POST',
    body: JSON.stringify({ p_ids: ids, p_month: month() }),
  }).then((r) => r.data)
}

export async function readAdminQuotas(s: Supa, ids: string[]) {
  const userFilter = ids.length === 1 ? `eq.${ids[0]}` : `in.(${ids.join(',')})`
  const userColumn = ids.length === 1 ? '' : 'user_id,'
  type UserRow = { user_id?: string }
  const [{ data: overrides }, { data: usage }, { data: credits }] = await Promise.all([
    call<Array<UserRow & { monthly_tokens: number | null; note: string | null }>>(s, `/rest/v1/ai_quota_overrides?user_id=${userFilter}&select=${userColumn}monthly_tokens,note`),
    call<Array<UserRow & { tokens: number; requests: number }>>(s, `/rest/v1/ai_usage?user_id=${userFilter}&month=eq.${month()}&select=${userColumn}tokens,requests`),
    call<Array<UserRow & { balance: number }>>(s, `/rest/v1/ai_credits?user_id=${userFilter}&select=${userColumn}balance`),
  ])
  const byUser = <T extends UserRow>(rows: T[]) => new Map(rows.map((row) => [row.user_id ?? ids[0], row]))
  const overrideByUser = byUser(overrides)
  const usageByUser = byUser(usage)
  const creditsByUser = byUser(credits)
  const defaultLimit = MONTHLY_LIMIT()
  // Chưa có số dư thì admin hiển thị trước số điểm chào mừng.
  const welcome = ids.some((id) => !creditsByUser.has(id)) ? await welcomeTokens() : 0
  return ids.map((id) => {
    const override = overrideByUser.get(id)
    const use = usageByUser.get(id)
    const credit = creditsByUser.get(id)
    return {
      override: override ? { monthlyTokens: override.monthly_tokens, note: override.note ?? '' } : null,
      defaultLimit,
      usedThisMonth: Number(use?.tokens ?? 0),
      requestsThisMonth: Number(use?.requests ?? 0),
      credits: credit ? Number(credit.balance) : welcome,
      welcomePending: !credit,
    }
  })
}

export async function readAdminQuota(s: Supa, id: string) {
  const [quota] = await readAdminQuotas(s, [id])
  return quota
}

export async function readAdminAiStats(s: Supa, days: number) {
  const { data } = await call<Array<{ day: string; model: string; provider: string; calls: number; errors: number; tokens: number; cost: number | null; avg_ms: number }>>(
    s,
    '/rest/v1/rpc/admin_ai_stats',
    { method: 'POST', body: JSON.stringify({ p_days: days }) },
  )
  return {
    days,
    rows: data.map((r) => ({
      day: r.day,
      model: r.model,
      provider: r.provider,
      calls: Number(r.calls),
      errors: Number(r.errors),
      tokens: Number(r.tokens),
      cost: r.cost == null ? null : Number(r.cost),
      avgMs: Number(r.avg_ms),
    })),
  }
}

const ACTIONS: ActionMap = {
  // giai đoạn 3–5: action nằm ở file riêng (mỗi nhánh agent chỉ sửa file của mình)
  ...CONTENT_ACTIONS,
  ...BANK_ACTIONS,
  ...STATS_ACTIONS,
  ...AI_MARGIN_ACTIONS,
  ...PAYMENT_ACTIONS,
  ...AI_FEEDBACK_ACTIONS,

  /** giao diện hỏi "tôi có quyền gì" để quyết định hiện trang hay 404 */
  me: { need: 'moderator', run: async (ctx) => ({ userId: ctx.userId, role: ctx.role }) },

  'users.list': {
    need: 'admin',
    run: async ({ s }, b) => {
      const page = Math.max(1, Math.floor(Number(b.page) || 1))
      const perPage = Math.min(100, Math.max(1, Math.floor(Number(b.perPage) || 20)))
      const q = str(b.q, 100)
      const { users, total } = await readAdminUsers(s, page, perPage, q)
      const ids = users.map((u) => u.id)
      const now = Date.now()
      const onlineSince = now - 2 * 60_000
      const [stats, flags, presence, returns] = ids.length
        ? await Promise.all([
            readAdminUserStats(s, ids),
            // bảng cờ lỗi thì danh sách vẫn phải hiện
            call<FlagRow[]>(s, `/rest/v1/security_flags?user_id=in.(${ids.join(',')})&select=user_id,strikes,last_at,last_action,last_ip`)
              .then((r) => r.data)
              .catch(() => [] as FlagRow[]),
            call<Array<{ user_id: string; last_seen: string | null }>>(s, `/rest/v1/presence?user_id=in.(${ids.join(',')})&select=user_id,last_seen`)
              .then((r) => r.data ?? [])
              .catch(() => []),
            call<PresenceReturnRow[]>(s, `/rest/v1/presence?user_id=in.(${ids.join(',')})&select=user_id,visits,active_days,first_day`)
              .then((r) => r.data ?? [])
              .catch(() => []),
          ])
        : [[], [], [], []]
      const byId = new Map(stats.map((x) => [x.user_id, x]))
      const flagById = new Map(flags.map((f) => [f.user_id, f]))
      const seenById = new Map(presence.map((r) => [r.user_id, r.last_seen]))
      const returnById = new Map(returns.map((r) => [r.user_id, r]))
      const rows = users.map((u) => {
        const seenAt = Date.parse(seenById.get(u.id) ?? '') || 0
        // Đăng nhập cũng là hoạt động; giữ mốc mới hơn nếu nhịp presence chưa kịp cập nhật.
        const activeAt = Math.max(seenAt, Date.parse(u.last_sign_in_at ?? '') || 0)
        return {
          ...toRow(u, byId.get(u.id), flagById.get(u.id)),
          lastActiveAt: activeAt ? new Date(activeAt).toISOString() : null,
          online: seenAt >= onlineSince,
          ...presenceReturnStats(returnById.get(u.id), now),
        }
      })
      rows.sort((a, b) => Number(b.online) - Number(a.online))
      return { users: rows, total, page, perPage }
    },
  },

  'users.ban': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'users.ban')
      // không ghi số giờ = khoá vô thời hạn (~100 năm)
      const hours = Math.floor(Number(b.hours) || 0)
      const reason = str(b.reason, 500)
      await call(ctx.s, `/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ ban_duration: hours > 0 ? `${hours}h` : '876000h' }) })
      forgetBan(id)
      await audit(ctx, 'users.ban', id, { hours: hours || null, reason })
      return { ok: true }
    },
  },

  'users.unban': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      // như ban/xoá: không tự gỡ khoá cho mình, không đụng admin khác
      await protectTarget(ctx, id, 'users.unban')
      await call(ctx.s, `/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ ban_duration: 'none' }) })
      forgetBan(id)
      // vẫn giữ số lần vi phạm; chỉ bỏ mốc khoá để lần vi phạm sau được tính
      await call(ctx.s, `/rest/v1/security_flags?user_id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ locked_until: null }) }).catch(() => {})
      await audit(ctx, 'users.unban', id)
      return { ok: true }
    },
  },

  /** Gỡ cờ theo dõi: xoá số lần vi phạm (không tự mở khoá tài khoản). */
  'security.clear': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'security.clear')
      await call(ctx.s, `/rest/v1/security_flags?user_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      await audit(ctx, 'security.clear', id)
      return { ok: true }
    },
  },

  /**
   * Xoá tài khoản: bắt gõ lại đúng email. Bảng con có `on delete cascade` (đề đồng bộ, tài liệu, hạn mức)
   * tự xoá theo; đề cộng đồng được GIỮ, chỉ mất chủ (`owner_id` → null, migration 20261110b). Tệp R2 xoá riêng, chỉ khi không còn tài khoản khác dùng chung tệp đó
   * (tên tệp là hash nội dung nên hai người tải cùng tệp sẽ trùng key).
   */
  'users.delete': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'users.delete')
      const user = await getUser(ctx.s, id)
      if (!user.email || str(b.confirmEmail).toLowerCase() !== user.email.toLowerCase()) throw new HttpError(400, 'Email xác nhận không khớp.')
      const { data: docs } = await call<Array<{ url: string }>>(ctx.s, `/rest/v1/user_documents?owner_id=eq.${id}&select=url`)
      const keys = [...new Set(docs.map((d) => r2DocKeyFromUrl(d.url ?? '')).filter((k): k is string => !!k))]
      // ảnh img/ của tài khoản: hàng user_images mất theo cascade nên phải lấy key trước khi xoá
      const imgRows: Array<{ key: string }> = []
      for (let from = 0; ; from += 1000) {
        const { data: page } = await call<Array<{ key: string }>>(ctx.s, `/rest/v1/user_images?owner_id=eq.${id}&select=key&order=key&limit=1000&offset=${from}`)
        imgRows.push(...page)
        if (page.length < 1000) break
      }
      const imgKeys = [...new Set(imgRows.map((i) => i.key).filter((k) => typeof k === 'string' && k.startsWith('img/')))]
      // ghi nhật ký TRƯỚC khi xoá: bước sau có lỗi thì vẫn còn dấu vết
      await audit(ctx, 'users.delete', id, { email: user.email, files: keys.length })
      try {
        await call(ctx.s, `/auth/v1/admin/users/${id}`, { method: 'DELETE' })
        forgetBan(id)
      } catch (err) {
        await audit(ctx, 'users.delete.failed', id, { email: user.email })
        throw err
      }
      // tài khoản đã mất: dọn tệp lỗi thì bỏ qua, không báo thất bại nữa
      let removed = 0
      for (const key of keys) {
        try {
          const { data: others } = await call<unknown[]>(ctx.s, `/rest/v1/user_documents?url=eq.${encodeURIComponent(`/api/files/${key}`)}&select=id&limit=1`)
          if (!others.length && (await deleteR2Object(key))) removed++
        } catch {
          /* tệp mồ côi vô hại */
        }
      }
      // ảnh: key là hash nội dung nên chỉ xoá khi không còn tài khoản nào khác tải cùng ảnh
      const failedKeys: string[] = []
      for (const key of imgKeys) {
        try {
          const { data: others } = await call<unknown[]>(ctx.s, `/rest/v1/user_images?key=eq.${encodeURIComponent(key)}&select=owner_id&limit=1`)
          if (others.length) continue
          if (await deleteR2Object(key)) removed++
          else failedKeys.push(key)
        } catch {
          failedKeys.push(key)
        }
      }
      if (failedKeys.length) await audit(ctx, 'users.delete.images_failed', id, { email: user.email, count: failedKeys.length, keys: failedKeys.slice(0, 50) })
      return { ok: true, filesRemoved: removed, imagesFailed: failedKeys.length }
    },
  },

  /** hạn mức AI riêng: monthlyTokens = số token / tháng, null = không giới hạn */
  'quota.set': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'quota.set')
      const raw = b.monthlyTokens
      const monthly = raw === null ? null : Math.floor(Number(raw))
      if (monthly !== null && !(monthly >= 0 && monthly <= 1e9)) throw new HttpError(400, 'Hạn mức không hợp lệ.')
      const note = str(b.note, 300)
      await call(ctx.s, '/rest/v1/ai_quota_overrides?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: id, monthly_tokens: monthly, note: note || null }),
      })
      await audit(ctx, 'quota.set', id, { monthlyTokens: monthly, note })
      return { ok: true }
    },
  },

  /** cộng điểm AI: cộng dồn `tokens` vào số dư của tài khoản (không mất khi sang tháng) */
  'credits.grant': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'credits.grant')
      const tokens = Math.floor(Number(b.tokens))
      if (!(tokens > 0 && tokens <= 100_000_000)) throw new HttpError(400, 'Số điểm cộng phải là số nguyên dương.')
      const note = str(b.note, 300)
      // chưa có dòng số dư: tặng quà chào mừng trước, không thì cộng tay sẽ tạo dòng và người này mất quà
      const { data: have } = await call<Array<{ balance: number }>>(ctx.s, `/rest/v1/ai_credits?user_id=eq.${id}&select=balance`)
      if (!have[0]) {
        await call(ctx.s, '/rest/v1/rpc/claim_ai_welcome', { method: 'POST', body: JSON.stringify({ p_user: id, p_tokens: await welcomeTokens() }) })
      }
      const { data: balance } = await call<number>(ctx.s, '/rest/v1/rpc/grant_ai_credits', {
        method: 'POST',
        body: JSON.stringify({ p_user: id, p_tokens: tokens }),
      })
      await audit(ctx, 'credits.grant', id, { tokens, balance, note })
      return { ok: true, balance: Number(balance) }
    },
  },

  /** bỏ hạn mức riêng: quay về mặc định AI_MONTHLY_TOKENS */
  'quota.clear': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'quota.clear')
      await call(ctx.s, `/rest/v1/ai_quota_overrides?user_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      await audit(ctx, 'quota.clear', id)
      return { ok: true }
    },
  },

  'quota.get': {
    need: 'admin',
    run: async ({ s }, b) => {
      const id = needUser(b.userId)
      const since = new Date(Date.now() - 24 * 3600_000).toISOString()
      const [quota, empty] = await Promise.all([
        readAdminQuota(s, id),
        // lượt AI hỏng (trả rỗng / luồng đứt) 24 giờ qua, được miễn điểm tới EMPTY_FREE_PER_DAY lượt: không đọc được thì bỏ qua
        call<Array<{ id: number }>>(s, `/rest/v1/ai_calls?user_id=eq.${id}&${FREE_FAIL_FILTER}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=100`).catch(() => null),
      ])
      return {
        ...quota,
        emptyDay: empty?.data.length ?? 0,
        freeEmpty: EMPTY_FREE_PER_DAY,
      }
    },
  },

  /** dung lượng lưu trữ (đồng bộ + tài liệu): mặc định 10 MB, nâng riêng qua bảng user_quota */
  'storage.get': {
    need: 'admin',
    run: async ({ s }, b) => {
      const id = needUser(b.userId)
      const [{ data: ov }, used] = await Promise.all([
        call<Array<{ max_bytes: number; note: string | null }>>(s, `/rest/v1/user_quota?user_id=eq.${id}&select=max_bytes,note`),
        call<number>(s, '/rest/v1/rpc/storage_used', { method: 'POST', body: JSON.stringify({ p_user: id }) })
          .then((r) => Number(r.data))
          .catch(() => null),
      ])
      return {
        override: ov[0] ? { maxBytes: Number(ov[0].max_bytes), note: ov[0].note ?? '' } : null,
        defaultBytes: 10 * 1024 * 1024,
        used,
      }
    },
  },

  /** maxBytes null = bỏ mức riêng, về 10 MB */
  'storage.set': {
    need: 'admin',
    run: async (ctx, b) => {
      const id = needUser(b.userId)
      await protectTarget(ctx, id, 'storage.set')
      if (b.maxBytes === null) {
        await call(ctx.s, `/rest/v1/user_quota?user_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
        await audit(ctx, 'storage.clear', id)
        return { ok: true }
      }
      const maxBytes = Math.floor(Number(b.maxBytes))
      if (!(maxBytes >= 1024 * 1024 && maxBytes <= 1024 * 1024 * 1024)) throw new HttpError(400, 'Dung lượng phải từ 1 MB đến 1024 MB.')
      const note = str(b.note, 300)
      await call(ctx.s, '/rest/v1/user_quota?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: id, max_bytes: maxBytes, note: note || null, updated_at: new Date().toISOString() }),
      })
      await audit(ctx, 'storage.set', id, { maxBytes, note })
      return { ok: true }
    },
  },

  'audit.list': {
    need: 'admin',
    run: async ({ s }, b) => {
      const page = Math.max(1, Math.floor(Number(b.page) || 1))
      const perPage = Math.min(100, Math.max(1, Math.floor(Number(b.perPage) || 30)))
      const from = (page - 1) * perPage
      const filter = 'or=(action.neq.bank.save,detail-%3E%3EisNew.is.null,detail-%3E%3EisNew.neq.true)'
      const { data, res } = await call<Array<{ id: number; admin_id: string | null; action: string; target: string | null; detail: unknown; created_at: string }>>(
        s,
        `/rest/v1/admin_audit?select=*&${filter}&order=created_at.desc&offset=${from}&limit=${perPage}`,
        { headers: { Prefer: 'count=exact' } },
      )
      const total = Number(res.headers.get('content-range')?.split('/')[1] ?? data.length)
      return {
        items: data.map((r) => ({ id: r.id, adminId: r.admin_id, action: r.action, target: r.target, detail: r.detail, createdAt: r.created_at })),
        total,
        page,
        perPage,
      }
    },
  },

  // ---------- giai đoạn 2: vận hành ----------

  /** {maintenance: {on, message, until}, announcements: {items: [...]}} */
  'settings.get': {
    need: 'moderator',
    run: async ({ s }) => {
      const { data } = await call<Array<{ key: string; value: unknown }>>(s, '/rest/v1/app_settings?select=key,value&key=in.(maintenance,announcements,pricing,ai_welcome)')
      const get = (k: string) => data.find((r) => r.key === k)?.value
      return {
        maintenance: get('maintenance') ?? { on: false },
        announcements: get('announcements') ?? { items: [] },
        pricing: get('pricing') ?? null,
        aiWelcome: get('ai_welcome') ?? null,
      }
    },
  },

  'settings.set': {
    need: 'admin',
    run: async (ctx, b) => {
      const key = str(b.key, 30)
      const v = (b.value ?? {}) as Record<string, unknown>
      let value: Record<string, unknown>
      if (key === 'maintenance') {
        const until = str(v.until, 40)
        if (until && isNaN(Date.parse(until))) throw new HttpError(400, 'Thời điểm kết thúc không hợp lệ.')
        value = { on: v.on === true, message: str(v.message, 500), until: until || null }
      } else if (key === 'announcements') {
        const raw = Array.isArray(v.items) ? (v.items as Array<Record<string, unknown>>) : []
        if (raw.length > 12) throw new HttpError(400, 'Tối đa 12 thông báo.')
        const items = raw.map((a) => {
          const item = { id: str(a?.id, 40), on: a?.on === true, title: str(a?.title, 100), text: str(a?.text, 500), image: str(a?.image, 200), tryPath: str(a?.tryPath, 200), until: str(a?.until, 40) || null }
          if (!item.id) throw new HttpError(400, 'Thông báo thiếu mã.')
          if (!item.title && !item.text && !item.image) throw new HttpError(400, 'Có thông báo còn trống, hãy nhập nội dung hoặc xoá đi.')
          // ảnh chỉ từ kho của app, nút "Dùng thử" chỉ đi trong app: dữ liệu này hiện cho mọi người xem
          if (item.image && !/^\/api\/files\/img\/[a-f0-9]{40}\.(png|jpg|webp|gif)$/.test(item.image)) throw new HttpError(400, 'Ảnh thông báo không hợp lệ.')
          if (item.tryPath && !/^\/(?![/\\])\S*$/.test(item.tryPath)) throw new HttpError(400, 'Đường dẫn "Dùng thử" phải nằm trong app, ví dụ /soan-de.')
          if (item.until && isNaN(Date.parse(item.until))) throw new HttpError(400, 'Thời điểm kết thúc không hợp lệ.')
          return item
        })
        if (items.filter((a) => a.on).length > 5) throw new HttpError(400, 'Chỉ bật tối đa 5 thông báo cùng lúc.')
        value = { items }
      } else if (key === 'pricing') {
        const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) ? x : NaN)
        const pointsPer1000 = int(v.pointsPer1000)
        const minVnd = int(v.minVnd)
        const maxVnd = int(v.maxVnd)
        if (!(pointsPer1000 >= 1 && pointsPer1000 <= 1000)) throw new HttpError(400, 'Số điểm mỗi 1.000đ phải từ 1 đến 1.000.')
        if (!(minVnd >= 1000 && maxVnd <= 10_000_000 && minVnd <= maxVnd) || minVnd % 1000 || maxVnd % 1000)
          throw new HttpError(400, 'Mức nạp tối thiểu / tối đa phải là bội số 1.000đ, tối thiểu ≤ tối đa.')
        const raw = Array.isArray(v.packs) ? (v.packs as Array<Record<string, unknown>>) : []
        if (raw.length < 1 || raw.length > 8) throw new HttpError(400, 'Cần từ 1 đến 8 gói.')
        const packs = raw.map((p) => {
          const vnd = int(p?.vnd)
          const bonus = typeof p?.bonus === 'number' ? Math.round(p.bonus * 1000) / 1000 : NaN
          if (!(vnd >= minVnd && vnd <= maxVnd) || vnd % 1000) throw new HttpError(400, 'Giá mỗi gói phải là bội số 1.000đ, nằm trong mức nạp tối thiểu – tối đa.')
          if (!(bonus >= 0 && bonus <= 1)) throw new HttpError(400, 'Thưởng lần đầu phải từ 0% đến 100%.')
          return { vnd, bonus }
        })
        if (new Set(packs.map((p) => p.vnd)).size !== packs.length) throw new HttpError(400, 'Hai gói trùng giá.')
        packs.sort((a, b) => a.vnd - b.vnd)
        const defaultVnd = packs.some((p) => p.vnd === v.defaultVnd) ? (v.defaultVnd as number) : packs[0].vnd
        value = { pointsPer1000, minVnd, maxVnd, packs, defaultVnd }
      } else if (key === 'ai_welcome') {
        const points = v.points
        if (typeof points !== 'number' || !Number.isInteger(points) || points < 0 || points > 10_000) throw new HttpError(400, 'Điểm chào mừng phải là số nguyên từ 0 đến 10.000.')
        value = { points }
      } else throw new HttpError(400, 'Cài đặt không tồn tại.')
      await call(ctx.s, '/rest/v1/app_settings?on_conflict=key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
      })
      _resetOpsCache()
      resetWelcomeCache()
      await audit(ctx, 'settings.set', key, value)
      return { ok: true, value }
    },
  },

  /** Thống kê gọi AI theo ngày và model; days 1..90 (mặc định 7) */
  'ai.stats': {
    need: 'admin',
    run: async ({ s }, b) => {
      return readAdminAiStats(s, Math.min(90, Math.max(1, Math.floor(Number(b.days) || 7))))
    },
  },

  /** Các lần gọi AI lỗi gần nhất */
  'ai.errors': {
    need: 'admin',
    run: async ({ s }, b) => {
      const limit = Math.min(100, Math.max(1, Math.floor(Number(b.limit) || 30)))
      const { data } = await call<Array<{ id: number; user_id: string | null; model: string; provider: string; error: string | null; ms: number; created_at: string }>>(
        s,
        `/rest/v1/ai_calls?ok=eq.false&select=id,user_id,model,provider,error,ms,created_at&order=created_at.desc&limit=${limit}`,
      )
      const ids = [...new Set(data.flatMap((r) => r.user_id ? [r.user_id] : []))]
      const since = new Date(Date.now() - 24 * 3600_000).toISOString()
      const [accounts, emptyCalls] = await Promise.all([
        Promise.all(ids.map((id) => getUser(s, id).catch(() => null))),
        ids.length ? call<Array<{ user_id: string }>>(
          s,
          `/rest/v1/ai_calls?user_id=in.(${ids.join(',')})&${FREE_FAIL_FILTER}&created_at=gte.${encodeURIComponent(since)}&select=user_id`,
        ) : null,
      ])
      const users = new Map(ids.map((id, i) => {
        const account = accounts[i]
        return [id, account ? toRow(account) : null] as const
      }))
      const emptyCounts = new Map<string, number>()
      for (const { user_id } of emptyCalls?.data ?? []) {
        emptyCounts.set(user_id, (emptyCounts.get(user_id) ?? 0) + 1)
      }
      return {
        freeEmpty: EMPTY_FREE_PER_DAY,
        items: data.map((r) => {
          const user = r.user_id ? users.get(r.user_id) : null
          return {
            id: r.id, userId: r.user_id, model: r.model, provider: r.provider, error: r.error, ms: r.ms, createdAt: r.created_at,
            userName: user?.name ?? '',
            userEmail: user?.email ?? '',
            emptyDay: r.user_id ? emptyCounts.get(r.user_id) ?? 0 : 0,
          }
        }),
      }
    },
  },

  /** Số đo máy chủ Postgres (CPU, RAM, ổ đĩa, kết nối). Không tốn tiền, giao diện tự gọi khi mở trang. */
  'db.metrics': {
    need: 'admin',
    run: async ({ s }) => {
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
      let metrics
      try {
        metrics = await readDbMetrics(s.base, key)
      } catch (err) {
        throw new HttpError(502, err instanceof Error ? err.message : String(err))
      }
      return {
        name: 'Primary Database',
        // vùng và gói máy không có trong metrics; đổi gói thì sửa env SUPABASE_REGION / SUPABASE_COMPUTE
        region: process.env.SUPABASE_REGION || 'ap-southeast-1',
        compute: process.env.SUPABASE_COMPUTE || 'Nano',
        checkedAt: new Date().toISOString(),
        ...metrics,
      }
    },
  },

  /** Danh sách provider để hiện sẵn các dòng kiểm tra (không gọi thử). */
  'health.targets': {
    need: 'admin',
    run: async ({ s }) => {
      const r2 = r2Info()
      const mask = (k: string) => (k ? `••••${k.slice(-4)}` : '')
      return {
        providers: await listProviders(),
        services: {
          supabase: { endpoint: s.base, keyMask: mask(process.env.SUPABASE_SERVICE_ROLE_KEY ?? '') },
          r2: { endpoint: r2.endpoint, keyMask: mask(r2.accessKeyId) },
        },
      }
    },
  },

  /** Lưu model, endpoint, API key của provider AI, áp dụng cho cả app. Key rỗng = giữ key đang dùng. */
  'ai.saveProvider': {
    need: 'admin',
    run: async (ctx, b) => {
      const provider = str(b.provider, 40)
      const model = str(b.model, 100)
      const endpoint = str(b.endpoint, 300).replace(/\/+$/, '')
      const apiKey = str(b.apiKey, 500)
      const cur = (await listProviders()).find((p) => p.provider === provider)
      if (!cur) throw new HttpError(400, 'Provider không hợp lệ.')
      if (model && !MODEL_NAME.test(model)) throw new HttpError(400, 'Tên model không hợp lệ.')
      if (apiKey && !/^[\x21-\x7e]+$/.test(apiKey)) throw new HttpError(400, 'API key không hợp lệ.')
      if (apiKey && !hasAiSecret()) throw new HttpError(400, 'Server chưa đặt AI_SETTINGS_SECRET (tối thiểu 32 ký tự) nên chưa lưu được API key.')
      const next = endpoint || cur.defaultEndpoint
      const changed = next !== cur.endpoint
      // đổi endpoint mà giữ key cũ thì key cũ bị gửi tới máy chủ mới
      if (changed && !apiKey) throw new HttpError(400, 'Đổi endpoint thì phải nhập lại API key.')
      const custom = next !== cur.defaultEndpoint
      if (changed && custom) {
        if (!isAllowedEndpoint(next)) throw new HttpError(400, 'Tên miền này chưa được cho phép. Thêm vào AI_ENDPOINT_ALLOWED_HOSTS trên Vercel rồi lưu lại.')
        try {
          await assertSafeEndpoint(next)
        } catch (err) {
          throw new HttpError(400, err instanceof Error ? err.message : 'Endpoint không hợp lệ.')
        }
      }
      const { data } = await call<Array<{ api_key_enc: string | null }>>(ctx.s, `/rest/v1/ai_provider_settings?provider=eq.${encodeURIComponent(provider)}&select=api_key_enc`)
      const savedModel = model && model !== cur.defaultModel ? model : null
      await call(ctx.s, '/rest/v1/ai_provider_settings?on_conflict=provider', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          provider,
          model: savedModel,
          base_url: custom ? next : null,
          api_key_enc: apiKey ? encryptKey(apiKey) : (data[0]?.api_key_enc ?? null),
          updated_at: new Date().toISOString(),
        }),
      })
      resetAiOverrides()
      await audit(ctx, 'ai.saveProvider', provider, { from: cur.model, model: savedModel ?? cur.defaultModel, endpoint: next, keyChanged: !!apiKey })
      return { providers: await listProviders() }
    },
  },

  /** Xoá cấu hình đã lưu, provider quay về biến môi trường. */
  'ai.resetProvider': {
    need: 'admin',
    run: async (ctx, b) => {
      const provider = str(b.provider, 40)
      if (!(await listProviders()).some((p) => p.provider === provider)) throw new HttpError(400, 'Provider không hợp lệ.')
      await call(ctx.s, `/rest/v1/ai_provider_settings?provider=eq.${encodeURIComponent(provider)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      resetAiOverrides()
      await audit(ctx, 'ai.resetProvider', provider, {})
      return { providers: await listProviders() }
    },
  },

  /** Kiểm tra tình trạng: Supabase, R2, từng provider AI, hoặc riêng `target`. Chỉ chạy khi admin bấm (tốn ít token). */
  health: {
    need: 'admin',
    run: async ({ s }, b) => {
      const target = str(b.target, 40)
      if (target && target !== 'supabase' && target !== 'r2' && !(await listProviders()).some((p) => p.provider === target)) throw new HttpError(400, 'Dịch vụ cần kiểm tra không hợp lệ.')
      const pingDb = () => {
      const t0 = Date.now()
      return fetch(`${s.base}/rest/v1/app_settings?select=key&limit=1`, { headers: s.headers, signal: AbortSignal.timeout(10_000) })
        .then((r) => ({ ok: r.ok, ms: Date.now() - t0, ...(r.ok ? {} : { error: `HTTP ${r.status}` }) }))
        .catch((e: unknown) => ({ ok: false, ms: Date.now() - t0, error: String(e) }))
      }
      const checkedAt = new Date().toISOString()
      if (target === 'supabase') return { checkedAt, supabase: await pingDb() }
      if (target === 'r2') return { checkedAt, r2: await pingR2() }
      if (target) return { checkedAt, providers: await pingProviders(target) }
      const [supabase, r2, providers] = await Promise.all([pingDb(), pingR2(), pingProviders()])
      return { checkedAt, supabase, r2, providers }
    },
  },
}

/** Đọc ảnh trang đề. Body lớn hơn các action khác nên kiểm quyền TRƯỚC khi đọc body. */
async function handleVision(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const ctx = await requireAdmin(req, res, 'admin', 'bank.vision')
  if (!ctx) return
  try {
    const body = JSON.parse(await readBody(req, 4 * 1024 * 1024)) as Body
    return json(res, 200, await readExamPages(body.images, ctx.userId))
  } catch (err) {
    const bad = err instanceof VisionInputError || err instanceof SyntaxError || (err instanceof Error && err.message.includes('quá lớn'))
    return json(res, bad ? 400 : 502, { error: err instanceof Error ? err.message : String(err) })
  }
}

export async function handleAdminRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (isMuseStatsRequest(req)) return handleMuseStats(req, res)
  if (!(await guard(req, res, 'admin'))) return
  if (req.method === 'OPTIONS') return json(res, 204, {})
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })
  if (new URL(req.url ?? '/', 'http://x').searchParams.has('vision')) return handleVision(req, res)
  let body: Body
  try {
    body = JSON.parse(await readBody(req, 64 * 1024)) as Body
  } catch {
    return json(res, 400, { error: 'Dữ liệu không hợp lệ.' })
  }
  const action = str(body.action, 50)
  const entry = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined
  // kiểm quyền trước: dò tên action lạ cũng tính là cố truy cập
  const ctx = await requireAdmin(req, res, entry?.need ?? 'admin', action || 'unknown')
  if (!ctx) return
  if (!entry) return json(res, 400, { error: 'Thao tác không tồn tại.' })
  try {
    return json(res, 200, await entry.run(ctx, body))
  } catch (err) {
    if (err instanceof HttpError) return json(res, err.code, { error: err.message })
    return json(res, 500, { error: safeError(err, isLocal(clientIp(req))) })
  }
}

export function adminMiddleware(req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void): void {
  if (!isMuseStatsRequest(req) && req.method !== 'POST' && req.method !== 'OPTIONS') return next()
  handleAdminRequest(req, res).catch((err: unknown) => json(res, 500, { error: safeError(err, isLocal(clientIp(req))) }))
}
