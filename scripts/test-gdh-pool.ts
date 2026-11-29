import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { GDH_POOL_CARDS, loadGdhExam, type GdhBankItem, type GdhLevel } from '../src/data/gdh'

const DATA_DIR = resolve(process.cwd(), 'src/data/gdh')

const FORBIDDEN_POS_RE =
  /(?:^|[^\p{L}])(?:[Đđ]áp án|[Pp]hương án|[Cc]âu|[Cc]họn|[Ýý])\s+[A-D](?=$|[^\p{L}])|(?:^|[^\p{L}])[Cc]ả\s+[A-D]\s+(?:và|,)\s*[A-D](?=$|[^\p{L}])|[Tt]ất cả các\s+(?:đáp án|phương án|ý)\s+trên|[Cc]ả\s+(?:hai|ba|bốn|2|3|4)\s+(?:đáp án|phương án|ý)(?:\s+trên)?|[Cc]ác\s+(?:đáp án|phương án|ý)\s+trên/u

const PROMPT_PREFIX_RE = /^(câu|bài)\s*\d+\s*[:.)]/i

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenSet(s: string): Set<string> {
  return new Set(normalizeText(s).split(' ').filter((w) => w.length > 1))
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const w of a) if (b.has(w)) inter++
  return inter / (a.size + b.size - inter)
}

function loadChapterJson(ch: number): GdhBankItem[] {
  const raw = readFileSync(resolve(DATA_DIR, `chuong-${ch}.json`), 'utf8')
  const parsed = JSON.parse(raw) as GdhBankItem[]
  assert.ok(Array.isArray(parsed), `chuong-${ch}.json phải là mảng JSON`)
  return parsed
}

function validateChapter(ch: number): { items: GdhBankItem[]; tokens: Map<string, Set<string>> } {
  const items = loadChapterJson(ch)
  const errors: string[] = []
  const counts: Record<GdhLevel, number> = { nb: 0, th: 0, vd: 0 }
  const seenIds = new Set<string>()
  const seenPrompts = new Map<string, string>()
  const tokens = new Map<string, Set<string>>()

  if (items.length !== 200) {
    errors.push(`Chương ${ch}: có ${items.length} câu, yêu cầu đúng 200 câu.`)
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const tag = `C${ch}[${i}] (${it?.id ?? 'no-id'})`
    if (!it || typeof it !== 'object') {
      errors.push(`${tag}: phần tử không hợp lệ`)
      continue
    }
    if (!it.id || typeof it.id !== 'string') errors.push(`${tag}: thiếu id`)
    else if (seenIds.has(it.id)) errors.push(`${tag}: trùng id ${it.id}`)
    else seenIds.add(it.id)

    if (it.level !== 'nb' && it.level !== 'th' && it.level !== 'vd') {
      errors.push(`${tag}: level không hợp lệ (${String(it.level)})`)
    } else {
      counts[it.level]++
    }

    if (typeof it.prompt !== 'string' || it.prompt.trim().length < 15) {
      errors.push(`${tag}: prompt quá ngắn hoặc rỗng`)
    } else {
      if (PROMPT_PREFIX_RE.test(it.prompt.trim())) {
        errors.push(`${tag}: prompt còn tiền tố "Câu N:" -> "${it.prompt.slice(0, 40)}"`)
      }
      const norm = normalizeText(it.prompt)
      if (seenPrompts.has(norm)) {
        errors.push(`${tag}: trùng prompt với ${seenPrompts.get(norm)}`)
      } else {
        seenPrompts.set(norm, it.id)
      }
      tokens.set(it.id, tokenSet(it.prompt))
    }

    if (!Array.isArray(it.options) || it.options.length !== 4) {
      errors.push(`${tag}: options phải có đúng 4 phương án`)
    } else {
      const optNorms = new Set<string>()
      for (let k = 0; k < 4; k++) {
        const opt = it.options[k]
        if (typeof opt !== 'string' || opt.trim().length === 0) {
          errors.push(`${tag}: phương án ${k} rỗng`)
          continue
        }
        const on = normalizeText(opt)
        if (optNorms.has(on)) errors.push(`${tag}: phương án ${k} trùng phương án khác`)
        optNorms.add(on)
        if (FORBIDDEN_POS_RE.test(opt)) {
          errors.push(`${tag}: phương án ${k} tham chiếu vị trí A/B/C/D hoặc "tất cả trên": "${opt}"`)
        }
      }
    }

    if (it.answer !== 0 && it.answer !== 1 && it.answer !== 2 && it.answer !== 3) {
      errors.push(`${tag}: answer phải là 0|1|2|3`)
    }

    if (typeof it.explanation !== 'string' || it.explanation.trim().length < 25) {
      errors.push(`${tag}: explanation quá ngắn (< 25 ký tự)`)
    } else if (FORBIDDEN_POS_RE.test(it.explanation)) {
      errors.push(`${tag}: explanation tham chiếu vị trí A/B/C/D: "${it.explanation}"`)
    }
  }

  if (counts.nb !== 80 || counts.th !== 70 || counts.vd !== 50) {
    errors.push(`Chương ${ch}: tỉ lệ độ khó hiện là nb=${counts.nb}, th=${counts.th}, vd=${counts.vd} (yêu cầu 80/70/50).`)
  }

  // Kiểm tra trùng lặp gần (Jaccard >= 0.85) trong cùng chương
  const entries = [...tokens.entries()]
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const sim = jaccard(entries[i][1], entries[j][1])
      if (sim >= 0.85) {
        const p1 = items.find((x) => x.id === entries[i][0])?.prompt ?? ''
        const p2 = items.find((x) => x.id === entries[j][0])?.prompt ?? ''
        errors.push(`Chương ${ch}: ${entries[i][0]} và ${entries[j][0]} quá giống nhau (sim=${sim.toFixed(2)}): "${p1.slice(0, 50)}" vs "${p2.slice(0, 50)}"`)
      }
    }
  }

  if (errors.length > 0) {
    console.error(errors.join('\n'))
    process.exit(1)
  }
  console.log(`✓ Chương ${ch}: 200 câu hợp lệ (nb=${counts.nb}, th=${counts.th}, vd=${counts.vd}), 0 lỗi vị trí, 0 trùng lặp.`)
  return { items, tokens }
}

async function main() {
  const argIdx = process.argv.indexOf('--chapter')
  if (argIdx !== -1) {
    const ch = Number(process.argv[argIdx + 1])
    assert.ok(ch >= 1 && ch <= 5, 'Số chương phải từ 1 đến 5')
    validateChapter(ch)
    return
  }

  const allTokens: Array<{ ch: number; id: string; set: Set<string>; prompt: string }> = []
  const bankById = new Map<string, GdhBankItem>()

  for (let ch = 1; ch <= 5; ch++) {
    const { items, tokens } = validateChapter(ch)
    for (const it of items) {
      bankById.set(it.id, it)
      const set = tokens.get(it.id)
      if (set) allTokens.push({ ch, id: it.id, set, prompt: it.prompt })
    }
  }

  // Kiểm tra trùng lặp liên chương
  const crossErrors: string[] = []
  for (let i = 0; i < allTokens.length; i++) {
    for (let j = i + 1; j < allTokens.length; j++) {
      if (allTokens[i].ch === allTokens[j].ch) continue
      if (jaccard(allTokens[i].set, allTokens[j].set) >= 0.88) {
        crossErrors.push(
          `Trùng liên chương C${allTokens[i].ch}:${allTokens[i].id} vs C${allTokens[j].ch}:${allTokens[j].id}: "${allTokens[i].prompt.slice(0, 50)}"`,
        )
      }
    }
  }
  if (crossErrors.length > 0) {
    console.error(crossErrors.join('\n'))
    process.exit(1)
  }
  console.log(`✓ Kiểm tra liên chương (1.000 câu): 0 trùng lặp.`)

  // Kiểm tra hàm loadGdhExam() cho cả 6 card
  for (const card of GDH_POOL_CARDS) {
    const exam = await loadGdhExam(card.id)
    const qs = exam.sections.flatMap((s) => s.questions)
    assert.equal(qs.length, 40, `${card.id}: phải rút đúng 40 câu`)
    const totalPts = qs.reduce((s, q) => s + q.points, 0)
    assert.equal(Math.round(totalPts * 100) / 100, 10, `${card.id}: tổng điểm phải bằng 10`)
    assert.equal(exam.settings?.instantFeedback, true)
    assert.equal(exam.settings?.noTimeLimit, true)
    assert.equal(exam.settings?.showScore, true)
    assert.equal(exam.settings?.poolId, card.id)

    const lv: Record<GdhLevel, number> = { nb: 0, th: 0, vd: 0 }
    const chCount = new Map<string, number>()
    for (const q of qs) {
      const orig = bankById.get(q.srcId ?? q.id)
      assert.ok(orig, `Không tìm thấy câu gốc ${q.id}`)
      lv[orig.level]++
      const prefix = orig.id.slice(0, 6) // gdh-cX
      chCount.set(prefix, (chCount.get(prefix) ?? 0) + 1)

      // Kiểm tra đáp án sau khi đảo phương án khớp đúng nội dung phương án gốc
      const chosenOpt = q.options?.find((o) => o.key === q.answer)
      assert.ok(chosenOpt, `${card.id} ${q.id}: thiếu đáp án sau khi đảo`)
      assert.equal(chosenOpt.text, orig.options[orig.answer], `${card.id} ${q.id}: lệch nội dung đáp án sau khi đảo`)
    }
    assert.deepEqual(lv, { nb: 16, th: 14, vd: 10 }, `${card.id}: sai phân bố độ khó`)
    if (card.id === 'gdh-tong-hop') {
      assert.equal(chCount.size, 5, 'Đề tổng hợp phải có đủ 5 chương')
      for (const [k, v] of chCount) assert.equal(v, 8, `Đề tổng hợp: ${k} phải có đúng 8 câu`)
    }
  }
  console.log('✓ Kiểm tra loadGdhExam() cho cả 6 card: rút 40 câu, phân bố độ khó & đảo đáp án chính xác 100%.')
}

void main()
