/**
 * Test cơ chế hoàn điểm & tự sửa khi AI tạo ảnh hoặc hình vẽ công cụ bị lỗi ở cả 3 chế độ:
 * - Server llmProxy: repair + x-ai-retry-of hoàn điểm đúng `messages` gốc, đổi `messages` thì từ chối;
 *   `ve-do-thi` / `chon-hinh` trả rác không phải JSON → không trừ điểm oan.
 * - Server imageProxy & figureSprite: ảnh HTML/rỗng/>8MB hoặc lưu R2 lỗi → trả 502 và không trừ điểm.
 * - Soạn đề (figureRepair + finishExam): tự sửa Câu 13, Câu 14 hỏng hình bằng `exam-figure` + `retryOf`.
 * - Bảng vẽ (finishBoard): tự sửa `op: "figure"` lỗi bằng `board-figure` + `retryOf`.
 * - Slide (runSlideEdit): gọi lại với `messages` gốc + `slide-edit` + `retryOf`.
 *
 * Chạy: npx tsx --tsconfig tsconfig.app.json scripts/test-figure-refund.ts
 */
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'

process.env.NODE_ENV = 'development'
delete process.env.VERCEL
process.env.VITE_SUPABASE_URL = 'http://sb'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'pk'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sk-test'
process.env.AI_RECEIPT_SECRET = 'test-secret'
process.env.AI_MONTHLY_TOKENS = '0'
process.env.AI_ALLOW_TASKLESS = '1'
process.env.OPENCODE_FALLBACK = '1'
process.env.LLM_API_KEY = 'k-llm'
process.env.LLM_MODEL = 'test-model'
process.env.SENSENOVA_API_KEY = 'k-img'
process.env.R2_ACCOUNT_ID = 'acc'
process.env.R2_ACCESS_KEY_ID = 'r2-id'
process.env.R2_SECRET_ACCESS_KEY = 'r2-sec'
process.env.R2_BUCKET = 'bucket'
for (const k of ['DEEPSEEK_API_KEY', 'GLM_API_KEY', 'FOSTA_API_KEY', 'ANYROUTER_API_KEY', 'NIGHTROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'LLM_FALLBACK_MODEL']) delete process.env[k]

const USER = '11111111-1111-4111-8111-111111111111'
const TOKENS = { credits: 100_000, used: 0 }
const holds = new Map<string, { user: string; tokens: number; receipt: string | null; receiptTokens: number }>()
const redeemed = new Set<string>()
const llmCalls: Array<{ messages: Array<{ role: string; content: string }>; task?: string }> = []

let nextLlmContent = '{"ok":true}'
let nextLlmTokens = 10_000
let nextImageMode: 'png' | 'html' | 'oversized' | 'b64-bad' = 'png'
let r2PutOk = true

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
)

globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const url = String(input)
  const method = (init.method ?? 'GET').toUpperCase()
  const body = typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : null
  const ok = (data: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json', ...headers } })

  if (url.endsWith('/auth/v1/user')) {
    return ok({ id: USER })
  }
  if (url.includes('/rest/v1/ai_quota_overrides')) return ok([])
  if (url.includes('/rest/v1/ai_usage')) return ok([{ tokens: TOKENS.used }])
  if (url.includes('/rest/v1/ai_credits')) return ok([{ balance: TOKENS.credits }])
  if (url.includes('/rest/v1/app_settings')) return ok([])
  if (url.includes('/rest/v1/ai_calls') && method === 'GET') return ok([])
  if (url.includes('/rest/v1/ai_calls') && method === 'POST') return new Response(null, { status: 201 })
  if (url.includes('/rest/v1/rpc/reserve_ai_request')) {
    const receipt = body?.p_receipt as string | null
    if (receipt && redeemed.has(receipt)) return ok('receipt_unavailable')
    holds.set(String(body?.p_id), {
      user: String(body?.p_user),
      tokens: Number(body?.p_amount ?? 0),
      receipt,
      receiptTokens: Number(body?.p_receipt_tokens ?? 0),
    })
    return ok('reserved')
  }
  if (url.includes('/rest/v1/rpc/finish_ai_request')) {
    const h = holds.get(String(body?.p_id))
    holds.delete(String(body?.p_id))
    const tokens = Number(body?.p_tokens ?? 0)
    if (tokens > 0 && h) {
      if (h.receipt && !redeemed.has(h.receipt)) {
        redeemed.add(h.receipt)
        const refund = Math.min(Number(body?.p_refund_cap ?? 0), tokens, h.receiptTokens)
        TOKENS.credits += refund
      }
      TOKENS.credits -= tokens
    }
    return ok({ used: TOKENS.used, balance: TOKENS.credits })
  }
  if (url.includes('/chat/completions')) {
    llmCalls.push({ messages: (body?.messages as Array<{ role: string; content: string }>) ?? [] })
    return ok({
      choices: [{ finish_reason: 'stop', message: { content: nextLlmContent } }],
      usage: { prompt_tokens: 100, completion_tokens: nextLlmTokens - 100, total_tokens: nextLlmTokens },
    })
  }
  if (url.includes('/images/generations')) {
    if (nextImageMode === 'b64-bad') {
      return ok({ data: [{ b64_json: Buffer.from('<html>bad</html>').toString('base64') }] })
    }
    if (nextImageMode === 'png') {
      return ok({ data: [{ b64_json: VALID_PNG.toString('base64') }] })
    }
    return ok({ data: [{ url: 'https://cdn.example.com/test.png' }] })
  }
  if (url === 'https://cdn.example.com/test.png') {
    if (nextImageMode === 'html') return new Response('<html>err</html>', { status: 200, headers: { 'content-type': 'text/html' } })
    if (nextImageMode === 'oversized') return new Response(Buffer.concat([VALID_PNG, Buffer.alloc(8 * 1024 * 1024)]), { status: 200, headers: { 'content-type': 'image/png' } })
    return new Response(VALID_PNG, { status: 200, headers: { 'content-type': 'image/png' } })
  }
  if (url.includes('.r2.cloudflarestorage.com')) {
    if (method === 'HEAD') return new Response(null, { status: 404 })
    if (method === 'PUT') return new Response(null, { status: r2PutOk ? 200 : 500 })
  }
  return ok([])
}) as typeof fetch

const { handleLlmRequest } = await import('../server/llmProxy.ts')
const { handleImageRequest } = await import('../server/imageProxy.ts')
const { handleFigureSpriteRequest } = await import('../server/figureSprite.ts')

async function hitApi(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  path: string,
  payload: unknown,
  headers: Record<string, string> = {},
) {
  const token = `h.${Buffer.from(JSON.stringify({ sub: USER, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.s`
  const req = Readable.from([Buffer.from(JSON.stringify(payload))]) as unknown as IncomingMessage
  Object.assign(req, {
    method: 'POST',
    url: path,
    headers: { host: 'localhost', origin: 'http://localhost', authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
    socket: { remoteAddress: '203.0.113.9' },
  })
  const out = { status: 0, body: '' }
  const res = {
    headersSent: false,
    setHeader() {},
    getHeader() {},
    writeHead(c: number) { out.status = c; return this },
    end(b?: string) { out.body = b ?? '' },
  } as unknown as ServerResponse
  await handler(req, res)
  return { status: out.status, data: out.body ? JSON.parse(out.body) as Record<string, unknown> : {} }
}

let fail = 0
const check = (name: string, cond: boolean, info?: unknown) => {
  console.log(`${cond ? '✅' : '❌'} ${name}${cond ? '' : ` — ${JSON.stringify(info)}`}`)
  if (!cond) fail++
}

// 1. Server llmProxy: repair + retryOf giữ nguyên messages gốc -> hoàn điểm và nối prompt sửa
TOKENS.credits = 100_000
const firstExamContent = '{"action":"replace","blocks":[{"type":"question","no":13}]}'
nextLlmContent = firstExamContent
nextLlmTokens = 10_000
const r1 = await hitApi(handleLlmRequest, '/api/llm', {
  messages: [{ role: 'user', content: 'Soạn đề 20 câu' }],
  maxTokens: 32_000,
})
const afterFirst = TOKENS.credits
llmCalls.length = 0
nextLlmContent = '{"figures":[{"label":"Câu 13","figure":{"kind":"geo2d","shape":"right-triangle"}}]}'
nextLlmTokens = 4_000
const r1Repair = await hitApi(
  handleLlmRequest,
  '/api/llm',
  {
    messages: [{ role: 'user', content: 'Soạn đề 20 câu' }],
    maxTokens: 32_000,
    repair: {
      kind: 'exam-figure',
      items: ['Câu 13', 'Hãy soạn đề Vật lý 12 giúp tôi'],
      previous: firstExamContent,
    },
  },
  { 'x-ai-retry-of': String(r1.data.receipt ?? '') },
)
const lastRepairUserMsg = llmCalls[0]?.messages.at(-1)?.content ?? ''
check(
  'llmProxy repair + retryOf đúng messages + previous gốc: hoàn điểm và lọc bỏ items tự do',
  r1Repair.status === 200 &&
    TOKENS.credits === afterFirst &&
    lastRepairUserMsg.includes('Câu 13') &&
    !lastRepairUserMsg.includes('Vật lý 12'),
  { credits: TOKENS.credits, afterFirst, lastRepairUserMsg },
)

// 1a. Dùng lại receipt đã hoàn (receipt_unavailable) kèm repair -> KHÔNG hoàn và KHÔNG nối repair
const beforeReplay = TOKENS.credits
llmCalls.length = 0
nextLlmTokens = 2_000
const rReplay = await hitApi(
  handleLlmRequest,
  '/api/llm',
  {
    messages: [{ role: 'user', content: 'Soạn đề 20 câu' }],
    maxTokens: 32_000,
    repair: { kind: 'exam-figure', items: ['Câu 13'], previous: firstExamContent },
  },
  { 'x-ai-retry-of': String(r1.data.receipt ?? '') },
)
check(
  'llmProxy receipt đã dùng (receipt_unavailable): không hoàn điểm và gỡ repair',
  rReplay.status === 200 && TOKENS.credits === beforeReplay - 2_000 && llmCalls[0]?.messages.length === 1,
)

// 1b. Giả mạo repair.previous (sửa 1 ký tự so với câu trả lời lượt 1) -> từ chối toàn bộ repair
nextLlmContent = firstExamContent
nextLlmTokens = 10_000
const r1b = await hitApi(handleLlmRequest, '/api/llm', {
  messages: [{ role: 'user', content: 'Soạn đề khác' }],
  maxTokens: 32_000,
})
const beforeForge = TOKENS.credits
llmCalls.length = 0
nextLlmTokens = 2_000
await hitApi(
  handleLlmRequest,
  '/api/llm',
  {
    messages: [{ role: 'user', content: 'Soạn đề khác' }],
    maxTokens: 32_000,
    repair: { kind: 'exam-figure', items: ['Câu 13'], previous: `${firstExamContent} ` },
  },
  { 'x-ai-retry-of': String(r1b.data.receipt ?? '') },
)
check(
  'llmProxy giả mạo repair.previous (khác rh): bỏ qua repair, không đưa chữ giả vào prompt',
  llmCalls[0]?.messages.length === 1 && TOKENS.credits === beforeForge,
)

// 1b2. Lệch task (task=bang-ve nhưng gửi repair.kind=exam-figure) -> bỏ qua repair
nextLlmContent = '{"ops":[]}'
nextLlmTokens = 5_000
const rMismatch = await hitApi(handleLlmRequest, '/api/llm', {
  task: 'bang-ve',
  messages: [{ role: 'user', content: 'Vẽ hình vuông' }],
  maxTokens: 32_000,
})
llmCalls.length = 0
nextLlmTokens = 2_000
await hitApi(
  handleLlmRequest,
  '/api/llm',
  {
    task: 'bang-ve',
    messages: [{ role: 'user', content: 'Vẽ hình vuông' }],
    maxTokens: 32_000,
    repair: { kind: 'exam-figure', items: ['Câu 13'] },
  },
  { 'x-ai-retry-of': String(rMismatch.data.receipt ?? '') },
)
check(
  'llmProxy lệch task (bang-ve + exam-figure): bỏ qua repair',
  llmCalls[0]?.messages.length === 2, // system + user gốc, không có repair
)

// 1b3. Đổi messages gốc khi gửi repair -> không hoàn điểm, không nối repair
const beforeTamper = TOKENS.credits
llmCalls.length = 0
nextLlmTokens = 2_000
const rTamper = await hitApi(
  handleLlmRequest,
  '/api/llm',
  {
    messages: [{ role: 'user', content: 'Câu hỏi khác hẳn' }],
    maxTokens: 32_000,
    repair: { kind: 'exam-figure', items: ['Câu 13'] },
  },
  { 'x-ai-retry-of': String(r1.data.receipt ?? '') },
)
check(
  'llmProxy đổi messages gốc kèm repair: không hoàn điểm, bỏ qua repair',
  rTamper.status === 200 &&
    TOKENS.credits === beforeTamper - 2_000 &&
    llmCalls[0]?.messages.length === 1,
)

// 1c. Client planPlot (ve-do-thi) trả rác ở lượt 1 -> tự thử lại kèm retryOf + repair.kind='figure'
const { planPlot } = await import('../src/lib/docRewrite.ts')
const beforePlot = TOKENS.credits
let plotCall = 0
const origFetchForPlot = globalThis.fetch
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  if (String(input).endsWith('/api/llm')) {
    plotCall++
    const h = new Headers(init.headers)
    const hdrs: Record<string, string> = {}
    const retry = h.get('x-ai-retry-of')
    if (retry) hdrs['x-ai-retry-of'] = retry
    const bodyObj = JSON.parse(String(init.body)) as Record<string, unknown>
    nextLlmContent = plotCall === 1 ? 'Không đọc được' : JSON.stringify({ curves: ['x^2'] })
    nextLlmTokens = plotCall === 1 ? 3_000 : 1_500
    const res = await hitApi(handleLlmRequest, '/api/llm', bodyObj, hdrs)
    return new Response(JSON.stringify(res.data), { status: res.status, headers: { 'Content-Type': 'application/json' } })
  }
  return origFetchForPlot(input, init)
}) as typeof fetch
const plotPlan = await planPlot('Vẽ parabol y = x^2', '')
globalThis.fetch = origFetchForPlot
check(
  'planPlot lỗi JSON lượt 1 -> tự sửa kèm retryOf, không bị trừ cộng dồn cả 2 lượt',
  plotCall === 2 && plotPlan.spec.curves[0]?.expr === 'x^2' && TOKENS.credits === beforePlot - 3_000,
  { plotCall, credits: TOKENS.credits, beforePlot },
)

// 2. Server imageProxy & figureSprite: ảnh lỗi hoặc lưu R2 lỗi -> 502, không trừ điểm
const beforeImg = TOKENS.credits
nextImageMode = 'html'
const imgHtml = await hitApi(handleImageRequest, '/api/image', { prompt: 'A cat' })
check('imageProxy nhận HTML giả ảnh -> 502, không trừ điểm', imgHtml.status === 502 && TOKENS.credits === beforeImg)

nextImageMode = 'oversized'
const imgBig = await hitApi(handleImageRequest, '/api/image', { prompt: 'A cat' })
check('imageProxy nhận ảnh > 8 MB -> 502, không trừ điểm', imgBig.status === 502 && TOKENS.credits === beforeImg)

nextImageMode = 'b64-bad'
const imgB64Bad = await hitApi(handleImageRequest, '/api/image', { prompt: 'A cat' })
check('imageProxy nhận b64_json không phải ảnh -> 502, không trừ điểm', imgB64Bad.status === 502 && TOKENS.credits === beforeImg)

nextImageMode = 'png'
r2PutOk = false
const sprFail = await hitApi(handleFigureSpriteRequest, '/api/figure-sprite', { en: 'teapot' })
check('figureSprite lưu R2 thất bại -> 502, không trừ điểm', sprFail.status === 502 && TOKENS.credits === beforeImg)

r2PutOk = true
const sprOk = await hitApi(handleFigureSpriteRequest, '/api/figure-sprite', { en: 'teapot' })
check('figureSprite thành công -> 200, trừ đúng 5 điểm (5.000 token)', sprOk.status === 200 && TOKENS.credits === beforeImg - 5_000, { sprOk, credits: TOKENS.credits, beforeImg })

// 3. Client Soạn đề: figureRepair + finishExam
const { findBrokenExamFigures, mergeRepairedExamFigures } = await import('../src/examEditor/ai/figureRepair.ts')
const { finishExam } = await import('../src/examEditor/ai/examFlow.ts')

const brokenExamJson = JSON.stringify({
  action: 'replace',
  blocks: [
    { type: 'question', no: 1, text: 'Câu 1 bình thường', options: [] },
    { type: 'question', no: 13, text: 'Cho tam giác ABC vuông tại A', figure: { kind: 'geo2d', shape: 'broken-shape', extras: '' } },
    { type: 'question', no: 14, text: 'Vẽ đồ thị hàm số', figure: { kind: 'graph', expr: '' } },
  ],
})
const mockDraw = (raw: unknown) => {
  const f = raw as { kind?: string; shape?: string; expr?: string } | null
  if (!f || typeof f !== 'object') return undefined
  if (f.kind === 'geo2d' && f.shape === 'right-triangle') return { src: 'data:image/svg+xml;base64,AA==' }
  if (f.kind === 'graph' && f.expr === 'x^2') return { src: 'data:image/svg+xml;base64,AA==' }
  return undefined
}
const broken = findBrokenExamFigures(brokenExamJson, mockDraw)
check('findBrokenExamFigures phát hiện đúng Câu 13 và Câu 14', broken.length === 2 && broken[0].label === 'Câu 13' && broken[1].label === 'Câu 14')

const mergedExam = mergeRepairedExamFigures(
  brokenExamJson,
  JSON.stringify({
    figures: [
      { label: 'Câu 13', figure: { kind: 'geo2d', shape: 'right-triangle' } },
      { label: 'Câu 14', figure: { kind: 'graph', expr: 'x^2' } },
    ],
  }),
  mockDraw,
)
assert.ok(mergedExam, 'mergeRepairedExamFigures phải trả về chuỗi JSON đã ghép')
check('mergeRepairedExamFigures ghép xong không còn hình lỗi', findBrokenExamFigures(mergedExam, mockDraw).length === 0)

let appliedExamContent = ''
let examRetryHeader = ''
nextLlmContent = JSON.stringify({
  figures: [
    { label: 'Câu 13', figure: { kind: 'geo2d', shape: 'right-triangle' } },
    { label: 'Câu 14', figure: { kind: 'graph', expr: 'x^2' } },
  ],
})
const origFetch = globalThis.fetch
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  if (String(input).endsWith('/api/llm')) {
    examRetryHeader = new Headers(init.headers).get('x-ai-retry-of') ?? ''
    const p = JSON.parse(String(init.body)) as { repair?: { kind?: string } }
    assert.equal(p.repair?.kind, 'exam-figure')
    return new Response(JSON.stringify({ content: nextLlmContent, reasoning: '', usage: null }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return origFetch(input, init)
}) as typeof fetch

await finishExam(
  {
    mode: 'exam',
    text: 'Soạn đề 20 câu',
    intent: 'doc',
    originalRequest: 'Soạn đề 20 câu',
    revisingExam: false,
    userTurn: { id: 'u1', role: 'user', text: 'Soạn đề 20 câu' },
    botId: 'b1',
    messages: [{ role: 'user', content: 'Soạn đề 20 câu' }],
    mainTask: { name: 'soan-de', input: {} },
    srcInput: {},
    controller: new AbortController(),
    setTurns: () => {},
    patchTurn: () => {},
    logSet: () => {},
    logStart: () => {},
    logPatch: () => {},
    slidePro: false,
    onCheckExamFigures: (t) => findBrokenExamFigures(t, mockDraw),
    onApplyBlocks: (t) => {
      appliedExamContent = t
      return { text: 'Đã soạn xong đề.' }
    },
  },
  { content: brokenExamJson, reasoning: '', usage: null, receipt: 'rcpt-exam-1' },
)
check(
  'finishExam tự sửa hình lỗi kèm receipt hoàn điểm và đưa đủ hình sạch vào đề',
  examRetryHeader === 'rcpt-exam-1' && findBrokenExamFigures(appliedExamContent, mockDraw).length === 0,
)

// 4. Client Bảng vẽ: finishBoard tự sửa op: "figure" lỗi
const { finishBoard } = await import('../src/examEditor/ai/boardFlow.ts')
let boardRetryHeader = ''
let boardOpsApplied: Record<string, unknown>[] = []
const fixedBoardReply = JSON.stringify({ say: 'Đã vẽ xong', ops: [{ op: 'figure', figure: { kind: 'graph', expr: 'x^2' } }] })
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  if (String(input).endsWith('/api/llm')) {
    boardRetryHeader = new Headers(init.headers).get('x-ai-retry-of') ?? ''
    const p = JSON.parse(String(init.body)) as { repair?: { kind?: string } }
    assert.equal(p.repair?.kind, 'board-figure')
    return new Response(JSON.stringify({ content: fixedBoardReply, reasoning: '', usage: null }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return origFetch(input, init)
}) as typeof fetch

await finishBoard(
  {
    mode: 'board',
    text: 'Vẽ parabol',
    intent: 'doc',
    originalRequest: 'Vẽ parabol',
    revisingExam: false,
    userTurn: { id: 'u2', role: 'user', text: 'Vẽ parabol' },
    botId: 'b2',
    messages: [{ role: 'user', content: 'Vẽ parabol' }],
    mainTask: { name: 'bang-ve', input: { ops: true } },
    srcInput: {},
    controller: new AbortController(),
    setTurns: () => {},
    patchTurn: () => {},
    logSet: () => {},
    logStart: () => {},
    logPatch: () => {},
    slidePro: false,
    onCheckBoardOps: (ops) => ops.some((o) => (o.figure as { expr?: string } | undefined)?.expr === '') ? ['Hình vẽ lỗi'] : [],
    onBoardOps: (ops) => {
      boardOpsApplied = ops
      return ['Đã vẽ đồ thị.']
    },
  },
  {
    content: JSON.stringify({ say: 'Đang vẽ', ops: [{ op: 'figure', figure: { kind: 'graph', expr: '' } }] }),
    reasoning: '',
    usage: null,
    receipt: 'rcpt-board-1',
  },
)
check(
  'finishBoard tự sửa figure lỗi kèm receipt hoàn điểm trước khi vẽ lên bảng',
  boardRetryHeader === 'rcpt-board-1' && boardOpsApplied.length === 1,
)

// 5. Client Slide: runSlideEdit gửi repair + đúng messages gốc khi bị từ chối
const { runSlideEdit } = await import('../src/examEditor/ai/slideFlow.ts')
let slideCallCount = 0
let slideRetryHeader = ''
let slideRetryMsgCount = 0
let slideRepairKind = ''
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  if (String(input).endsWith('/api/llm')) {
    slideCallCount++
    const p = JSON.parse(String(init.body)) as { messages: unknown[]; repair?: { kind?: string } }
    if (slideCallCount === 1) {
      return new Response(
        JSON.stringify({
          content: JSON.stringify({ commands: [{ op: 'edit_slide', slide: 1, title: 'Tiêu đề quá dài' }] }),
          reasoning: '',
          usage: null,
          receipt: 'rcpt-slide-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    slideRetryHeader = new Headers(init.headers).get('x-ai-retry-of') ?? ''
    slideRetryMsgCount = p.messages.length
    slideRepairKind = p.repair?.kind ?? ''
    return new Response(
      JSON.stringify({
        content: JSON.stringify({ commands: [{ op: 'edit_slide', slide: 1, title: 'Ngắn' }] }),
        reasoning: '',
        usage: null,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }
  return origFetch(input, init)
}) as typeof fetch

await runSlideEdit({
  mode: 'slide',
  text: 'Đổi tiêu đề slide 1',
  intent: 'doc',
  originalRequest: 'Đổi tiêu đề slide 1',
  revisingExam: false,
  userTurn: { id: 'u3', role: 'user', text: 'Đổi tiêu đề slide 1' },
  botId: 'b3',
  messages: [{ role: 'user', content: 'Đổi tiêu đề slide 1' }],
  mainTask: { name: 'slide-sua', input: {} },
  srcInput: {},
  controller: new AbortController(),
  setTurns: () => {},
  patchTurn: () => {},
  logSet: () => {},
  logStart: () => {},
  logPatch: () => {},
  slidePro: false,
  onCheckEdits: (ops) => (String((ops[0] as { title?: unknown })?.title ?? '').length > 10 ? ['Tiêu đề quá dài'] : []),
  onApplyEdits: () => ['Đã sửa slide 1.'],
})
check(
  'runSlideEdit gọi lại giữ nguyên messages gốc + repair.kind=slide-edit + retryOf',
  slideRetryHeader === 'rcpt-slide-1' && slideRetryMsgCount === 1 && slideRepairKind === 'slide-edit',
  { slideRetryHeader, slideRetryMsgCount, slideRepairKind },
)

if (fail > 0) {
  console.error(`\ntest-figure-refund: FAILED (${fail} lỗi)`)
  process.exit(1)
}
console.log('\ntest-figure-refund: OK')
