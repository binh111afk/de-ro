/** Luồng bảng vẽ: câu trả lời có lệnh vẽ thì áp lên bảng (tự sửa 1 lần nếu hình công cụ lỗi), không thì là câu trả lời chữ. */
import { AiQuotaError, extractJson, type LlmResult } from '@/lib/llm'
import { askAgain, type TurnCtx } from './flowKit'
import { AI_EFFORT } from './slideGen'
import { closeLog } from './turns'

function parseOps(content: string): { say: string; ops: Record<string, unknown>[] } | null {
  try {
    const raw = extractJson(content) as { say?: unknown; ops?: unknown }
    if (!Array.isArray(raw.ops)) return null
    return {
      say: typeof raw.say === 'string' ? raw.say : '',
      ops: raw.ops.filter((o): o is Record<string, unknown> => !!o && typeof o === 'object'),
    }
  } catch {
    return null
  }
}

export async function finishBoard(ctx: TurnCtx, res: LlmResult) {
  const { patchTurn, onBoardOps, onCheckBoardOps, messages, mainTask, controller, originalRequest, logStart, logSet } = ctx
  let say = res.content
  let lines: string[] = []
  let appliedOps = false
  let failed = false

  if (onBoardOps && /"ops"\s*:/.test(res.content)) {
    let parsed = parseOps(res.content)
    let broken = parsed ? (onCheckBoardOps?.(parsed.ops) ?? []) : ['JSON lệnh vẽ không đọc được']
    if (broken.length > 0) {
      logStart('Sửa hình vẽ lỗi', broken.join(', '))
      const repaired = await askAgain(
        messages,
        { kind: 'board-figure', previous: res.content },
        res,
        { signal: controller.signal, reasoningEffort: AI_EFFORT.exam, task: mainTask },
      ).catch((err: unknown) => {
        controller.signal.throwIfAborted()
        if (err instanceof AiQuotaError) throw err
        return null
      })
      const next = repaired ? parseOps(repaired.content) : null
      if (next) {
        const nextBroken = onCheckBoardOps?.(next.ops) ?? []
        if (!nextBroken.length || nextBroken.length < broken.length) {
          parsed = next
          broken = nextBroken
        }
      }
      logSet((l) => closeLog(l, broken.length ? 'failed' : 'done'))
    }

    if (parsed && parsed.ops.length > 0) {
      appliedOps = true
      lines = onBoardOps(parsed.ops)
      say = parsed.say
    } else {
      failed = true
      say = 'AI trả lệnh vẽ không đọc được, bạn thử nói lại ngắn hơn nhé.'
    }
  }
  const text = [say.trim(), lines.length ? lines.map((l) => `• ${l}`).join('\n') : '', lines.length ? 'Bấm Ctrl+Z trên bảng nếu muốn hoàn tác.' : '']
    .filter(Boolean).join('\n\n')
  patchTurn((t) => ({
    text,
    pending: false,
    intent: appliedOps || failed ? 'doc' : 'chat',
    ...(failed && originalRequest ? { retry: originalRequest } : {}),
    ...(t.log ? { log: appliedOps ? closeLog(t.log, 'done') : failed ? closeLog(t.log, 'failed') : undefined } : {}),
  }))
}
