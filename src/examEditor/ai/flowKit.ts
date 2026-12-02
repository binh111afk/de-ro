/** Phần dùng chung của ba luồng đề / slide / bảng vẽ: ngữ cảnh một lượt, gọi lại, nhật ký chạy theo stream. */
import type { Dispatch, SetStateAction } from 'react'
import { callLlm, type LlmMessage, type LlmProgress, type LlmRepair } from '@/lib/llm'
import { chatOnly, isExamMutationReply, type AiApplyResult } from '@/lib/aiDocContext'
import type { AiSlidePayload, DeckPlan, ProStyle } from '@/lib/aiDeck'
import type { SlideEditOp } from '@/lib/slideEdit'
import { closeLog, tailLine, type ActStep, type AiMode, type ChatTurn } from './turns'

export type AiTask = { name: string; input: Record<string, unknown> }

/** Mọi thứ một lượt gửi cần, dựng trong `send` (AiPanel) rồi đưa cho luồng tương ứng. */
export interface TurnCtx {
  mode: AiMode
  text: string
  intent: 'doc' | 'chat'
  originalRequest: string
  revisingExam: boolean
  userTurn: ChatTurn
  botId: string
  messages: LlmMessage[]
  mainTask: AiTask
  srcInput: Record<string, unknown>
  controller: AbortController
  setTurns: Dispatch<SetStateAction<ChatTurn[]>>
  patchTurn: (p: (turn: ChatTurn) => Partial<ChatTurn>) => void
  logSet: (f: (log: ActStep[]) => ActStep[]) => void
  logStart: (label: string, note?: string) => void
  logPatch: (p: Partial<ActStep>) => void
  contextSummary?: string
  documentDigest?: string
  editContext?: string
  slidePro: boolean
  /** kiểu slide Chuyên nghiệp người dùng đã nói trong yêu cầu */
  proStyle?: ProStyle
  /** nội dung chữ ghép từ tệp/nguồn đã đính kèm (dùng cho chế độ giữ nguyên chữ) */
  sourceText?: string
  onApplyBlocks?: (text: string, allowReplace: boolean, request?: string) => AiApplyResult | undefined
  onApplySlides?: (text: string, plan?: DeckPlan) => number | Promise<number>
  onAppendSlide?: (page: AiSlidePayload, plan: DeckPlan) => void | Promise<void>
  onApplyEdits?: (ops: SlideEditOp[], signal: AbortSignal) => string[] | Promise<string[]>
  /** lỗi nội dung nếu áp thử các lệnh (không đổi bài) */
  onCheckEdits?: (ops: SlideEditOp[]) => string[]
  onCheckExamFigures?: (text: string) => Array<{ label: string; stem: string; figure: unknown }>
  onBoardOps?: (ops: Record<string, unknown>[]) => string[]
  onCheckBoardOps?: (ops: Record<string, unknown>[]) => string[]
}

/** Gọi lại một lượt chưa dùng được: giữ nguyên `prior` để khớp biên nhận, kèm chỉ dẫn sửa do server dựng. */
export const askAgain = (
  prior: LlmMessage[],
  repair: LlmRepair,
  first: { receipt?: string },
  opts: Parameters<typeof callLlm>[1],
) => callLlm(prior, { ...opts, retryOf: first.receipt, repair })

/** Nhật ký theo stream: chưa đọc đủ lệnh thì không khẳng định đang viết, sửa hay xóa. */
export function createLiveLog({ mode, text, logSet, logStart, logPatch }: Pick<TurnCtx, 'mode' | 'text' | 'logSet' | 'logStart' | 'logPatch'>) {
  const onlyChat = chatOnly(text)
  // `as`: được gán trong callback nên TS không được thu hẹp kiểu về ''
  let phase = '' as '' | 'think' | 'write'
  let phaseAt = Date.now()
  let liveAt = 0
  let writeLabel = 'Trả lời'
  const secs = () => {
    const s = Math.max(1, Math.round((Date.now() - phaseAt) / 1000))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return h ? `${h} giờ${m ? ` ${m} phút` : ''}` : m ? `${m} phút${s % 60 ? ` ${s % 60} giây` : ''}` : `${s} giây`
  }
  const onProgress = (p: LlmProgress) => {
    // server gọi lại / chuyển nguồn AI: giáo viên không cần biết. Bước đang chạy quay về "Suy nghĩ" (đếm giây tiếp),
    // không để nhật ký trống (nguồn mới có thể không stream suy luận)
    if (p.phase === 'retry') {
      if (phase !== 'think') phaseAt = Date.now()
      phase = 'think'
      logSet((l) => [...l.filter((s) => s.state !== 'active' && s.label !== 'Suy nghĩ'), { label: 'Suy nghĩ', state: 'active' }])
      return
    }
    if (p.phase === 'think') {
      if (phase !== 'think') {
        phase = 'think'
        phaseAt = Date.now()
        logStart('Suy nghĩ')
      }
      if (Date.now() - liveAt < 200) return
      liveAt = Date.now()
      logPatch({ note: secs(), live: tailLine(p.thinking, 140) || undefined })
      return
    }
    if (phase !== 'write') {
      // tính số giây TRƯỚC khi đổi phaseAt (hàm cập nhật state chạy sau)
      const took = secs()
      if (phase === 'think') logSet((l) => closeLog(l, 'done', took))
      phase = 'write'
      phaseAt = Date.now()
      // Dấu mở JSON / markdown chưa cho biết AI đang làm gì.
      writeLabel = 'Trả lời'
      logStart(writeLabel)
    }
    const mutation = (mode === 'exam' || mode === 'online') && !onlyChat && isExamMutationReply(p.text)
    const label = mutation ? 'Chuẩn bị thay đổi'
      : /^\s*(?:```(?:json)?\s*)?\{\s*"action"\s*:\s*"ask"/.test(p.text) ? 'Hỏi thêm thông tin'
      : mode === 'slide' && /"slides"\s*:\s*\[/.test(p.text) ? 'Lập dàn ý'
      : mode === 'board' && /"ops"\s*:\s*\[\s*\{/.test(p.text) ? 'Chuẩn bị thay đổi'
      : 'Trả lời'
    // Nhãn phải theo kịp lệnh vừa nhận, kể cả khi phần chữ chạy theo đang bị giới hạn tần suất.
    if (label !== writeLabel) {
      writeLabel = label
      logPatch({ label })
    }
    if (Date.now() - liveAt < 200) return
    liveAt = Date.now()
    const n = mutation ? (p.text.match(/"type"\s*:\s*"(?:question|essay)"/g) ?? []).length : 0
    const stem = [...p.text.matchAll(/"text"\s*:\s*"((?:[^"\\]|\\.)*)/g)].at(-1)?.[1]
    logPatch({
      note: n ? `${n} câu` : undefined,
      live: stem ? tailLine(stem.replace(/\\n/g, ' ').replace(/\\(.)/g, '$1'), 110) : undefined,
    })
  }
  return {
    onProgress,
    secs,
    phase: () => phase,
    /** true = vừa cập nhật chưa đầy 200 ms, bỏ qua lần này */
    throttled: () => {
      if (Date.now() - liveAt < 200) return true
      liveAt = Date.now()
      return false
    },
  }
}

export type LiveLog = ReturnType<typeof createLiveLog>
