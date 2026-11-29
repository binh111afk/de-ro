/**
 * Kiểm tra và ghép lại các cấu hình hình vẽ (`figure`) bị lỗi khi AI soạn/sửa đề.
 * Giúp tự động sửa lại đúng các câu có hình hỏng trong một lượt gọi lại kèm biên nhận hoàn điểm.
 */
import { extractJson } from '@/lib/llm'

export interface BrokenExamFigure {
  label: string
  stem: string
  figure: unknown
}

function blockLabel(b: Record<string, unknown>): string {
  if (b.type === 'question') return `Câu ${b.no ?? '?'}`
  if (b.type === 'essay') return `Bài ${b.no ?? '?'}`
  return 'đoạn văn'
}

function blockStem(b: Record<string, unknown>): string {
  if (typeof b.text === 'string') return b.text
  if (Array.isArray(b.text)) {
    return b.text
      .map((s) => (typeof s === 'string' ? s : s && typeof s === 'object' && typeof (s as { text?: unknown }).text === 'string' ? (s as { text: string }).text : ''))
      .join('')
  }
  return ''
}

function inspectBlock(item: unknown, draw: (raw: unknown) => unknown, out: BrokenExamFigure[]) {
  if (!item || typeof item !== 'object') return
  const b = item as Record<string, unknown>
  const label = blockLabel(b)
  const stem = blockStem(b)
  if ('figure' in b) {
    let ok = false
    try {
      ok = Boolean(draw(b.figure))
    } catch {
      ok = false
    }
    if (!ok) out.push({ label, stem, figure: b.figure })
  }
  if (Array.isArray(b.text)) {
    for (const s of b.text) {
      if (!s || typeof s !== 'object') continue
      const img = (s as { image?: unknown }).image
      if (!img || typeof img !== 'object') continue
      const { src, figure } = img as { src?: unknown; figure?: unknown }
      if (src || figure == null) continue
      let ok = false
      try {
        const parsed = typeof figure === 'string' ? JSON.parse(figure) : figure
        ok = Boolean(draw(parsed))
      } catch {
        ok = false
      }
      if (!ok) out.push({ label, stem, figure })
    }
  }
}

/** Tìm các hình vẽ trong JSON đề (blocks hoặc patch) không dựng được qua `draw`. */
export function findBrokenExamFigures(jsonText: string, draw: (raw: unknown) => unknown): BrokenExamFigure[] {
  let raw: Record<string, unknown>
  try {
    raw = extractJson<Record<string, unknown>>(jsonText)
  } catch {
    return []
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  const out: BrokenExamFigure[] = []
  if (Array.isArray(raw.blocks)) {
    for (const item of raw.blocks) inspectBlock(item, draw, out)
  }
  if (Array.isArray(raw.patch)) {
    for (const p of raw.patch) {
      if (!p || typeof p !== 'object') continue
      const patch = p as { blocks?: unknown; block?: unknown }
      const list = Array.isArray(patch.blocks) ? patch.blocks : patch.block ? [patch.block] : []
      for (const item of list) inspectBlock(item, draw, out)
    }
  }
  return out
}

const normLabel = (s: string) => s.normalize('NFC').trim().toLowerCase()

/** Ghép danh sách `{ figures: [{ label, figure }] }` đã sửa vào lại JSON đề gốc. */
export function mergeRepairedExamFigures(
  originalJsonText: string,
  repairJsonText: string,
  draw: (raw: unknown) => unknown,
): string | null {
  let orig: Record<string, unknown>
  let rep: Record<string, unknown>
  try {
    orig = extractJson<Record<string, unknown>>(originalJsonText)
    rep = extractJson<Record<string, unknown>>(repairJsonText)
  } catch {
    return null
  }
  if (!orig || typeof orig !== 'object' || !rep || typeof rep !== 'object') return null
  // Trường hợp model trả luôn bản đề hoàn chỉnh
  if (Array.isArray(rep.blocks) || Array.isArray(rep.patch)) return repairJsonText

  const fixes = Array.isArray(rep.figures)
    ? rep.figures.filter((f): f is { label?: unknown; figure?: unknown } => !!f && typeof f === 'object' && 'figure' in f)
    : []
  if (!fixes.length) return null

  const used = new Set<number>()
  const pickFix = (label: string): unknown | undefined => {
    const target = normLabel(label)
    let idx = fixes.findIndex((f, i) => !used.has(i) && typeof f.label === 'string' && normLabel(f.label) === target)
    if (idx < 0) idx = fixes.findIndex((_, i) => !used.has(i))
    if (idx < 0) return undefined
    used.add(idx)
    return fixes[idx].figure
  }

  const patchBlock = (item: unknown) => {
    if (!item || typeof item !== 'object') return
    const b = item as Record<string, unknown>
    const label = blockLabel(b)
    if ('figure' in b) {
      let ok = false
      try { ok = Boolean(draw(b.figure)) } catch { ok = false }
      if (!ok) {
        const fixed = pickFix(label)
        if (fixed !== undefined) b.figure = fixed
      }
    }
    if (Array.isArray(b.text)) {
      for (const s of b.text) {
        if (!s || typeof s !== 'object') continue
        const img = (s as { image?: unknown }).image as { src?: unknown; figure?: unknown } | undefined
        if (!img || typeof img !== 'object' || img.src || img.figure == null) continue
        let ok = false
        try {
          const parsed = typeof img.figure === 'string' ? JSON.parse(img.figure) : img.figure
          ok = Boolean(draw(parsed))
        } catch {
          ok = false
        }
        if (!ok) {
          const fixed = pickFix(label)
          if (fixed !== undefined) img.figure = fixed
        }
      }
    }
  }

  if (Array.isArray(orig.blocks)) {
    for (const item of orig.blocks) patchBlock(item)
  }
  if (Array.isArray(orig.patch)) {
    for (const p of orig.patch) {
      if (!p || typeof p !== 'object') continue
      const patch = p as { blocks?: unknown; block?: unknown }
      const list = Array.isArray(patch.blocks) ? patch.blocks : patch.block ? [patch.block] : []
      for (const item of list) patchBlock(item)
    }
  }
  return JSON.stringify(orig)
}
