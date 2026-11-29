import type { Exam, Option, Question } from '../types'

export type GdhLevel = 'nb' | 'th' | 'vd'
export type GdhChapter = 1 | 2 | 3 | 4 | 5

export interface GdhBankItem {
  id: string
  level: GdhLevel
  prompt: string
  options: [string, string, string, string]
  answer: 0 | 1 | 2 | 3
  explanation: string
}

export interface GdhPoolCard {
  id: string
  title: string
  subject: 'Giáo dục học'
  grade: 'Đại học'
  school: 'Đại học'
  drawCount: number
  poolSize: number
  preview: string
  chapters: GdhChapter[]
}

export const GDH_POOL_CARDS: GdhPoolCard[] = [
  {
    id: 'gdh-chuong-1',
    title: 'Ôn thi cuối kỳ Giáo dục học — Chương 1: Nhập môn nghề giáo',
    subject: 'Giáo dục học',
    grade: 'Đại học',
    school: 'Đại học',
    drawCount: 40,
    poolSize: 200,
    preview: 'Đặc điểm lao động sư phạm, vị trí vai trò nghề dạy học, phẩm chất và năng lực nhà giáo, chuẩn nghề nghiệp giáo viên.',
    chapters: [1],
  },
  {
    id: 'gdh-chuong-2',
    title: 'Ôn thi cuối kỳ Giáo dục học — Chương 2: Những vấn đề chung của Giáo dục học',
    subject: 'Giáo dục học',
    grade: 'Đại học',
    school: 'Đại học',
    drawCount: 40,
    poolSize: 200,
    preview: 'Đối tượng, nhiệm vụ, phương pháp nghiên cứu GDH, các yếu tố ảnh hưởng sự hình thành và phát triển nhân cách, hệ thống giáo dục.',
    chapters: [2],
  },
  {
    id: 'gdh-chuong-3',
    title: 'Ôn thi cuối kỳ Giáo dục học — Chương 3: Hoạt động giáo dục ở nhà trường phổ thông',
    subject: 'Giáo dục học',
    grade: 'Đại học',
    school: 'Đại học',
    drawCount: 40,
    poolSize: 200,
    preview: 'Bản chất, động lực, logic quá trình giáo dục, các nguyên tắc, nội dung, phương pháp và đánh giá kết quả giáo dục.',
    chapters: [3],
  },
  {
    id: 'gdh-chuong-4',
    title: 'Ôn thi cuối kỳ Giáo dục học — Chương 4: Công tác chủ nhiệm lớp ở trường phổ thông',
    subject: 'Giáo dục học',
    grade: 'Đại học',
    school: 'Đại học',
    drawCount: 40,
    poolSize: 200,
    preview: 'Vị trí, vai trò, nhiệm vụ GVCN, xây dựng tập thể lớp, lập kế hoạch chủ nhiệm, sinh hoạt lớp và phối hợp giáo dục.',
    chapters: [4],
  },
  {
    id: 'gdh-chuong-5',
    title: 'Ôn thi cuối kỳ Giáo dục học — Chương 5: Tổ chức hoạt động trải nghiệm ở nhà trường phổ thông',
    subject: 'Giáo dục học',
    grade: 'Đại học',
    school: 'Đại học',
    drawCount: 40,
    poolSize: 200,
    preview: 'Mục tiêu, mạch nội dung, phương thức tổ chức hoạt động trải nghiệm theo CT GDPT 2018, chu trình Kolb và đánh giá.',
    chapters: [5],
  },
  {
    id: 'gdh-tong-hop',
    title: 'Ôn thi cuối kỳ Giáo dục học — Đề tổng hợp 5 chương',
    subject: 'Giáo dục học',
    grade: 'Đại học',
    school: 'Đại học',
    drawCount: 40,
    poolSize: 1000,
    preview: 'Đề tổng ôn cuối kỳ rút ngẫu nhiên 40 câu đều từ 5 chương (8 câu/chương) theo tỉ lệ Nhận biết – Thông hiểu – Vận dụng.',
    chapters: [1, 2, 3, 4, 5],
  },
]

const CARD_BY_ID = new Map(GDH_POOL_CARDS.map((c) => [c.id, c]))

export function isGdhPoolId(id?: string): boolean {
  return Boolean(id && CARD_BY_ID.has(id))
}

function shuffled<T>(arr: readonly T[]): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function pickByLevel(items: GdhBankItem[], quotas: Record<GdhLevel, number>): GdhBankItem[] {
  const byLevel: Record<GdhLevel, GdhBankItem[]> = { nb: [], th: [], vd: [] }
  for (const item of items) byLevel[item.level].push(item)
  const picked: GdhBankItem[] = [
    ...shuffled(byLevel.nb).slice(0, quotas.nb),
    ...shuffled(byLevel.th).slice(0, quotas.th),
    ...shuffled(byLevel.vd).slice(0, quotas.vd),
  ]
  if (picked.length < quotas.nb + quotas.th + quotas.vd) {
    const used = new Set(picked.map((p) => p.id))
    const need = quotas.nb + quotas.th + quotas.vd - picked.length
    picked.push(...shuffled(items.filter((i) => !used.has(i.id))).slice(0, need))
  }
  return picked
}

const KEYS = ['A', 'B', 'C', 'D'] as const

function toQuestion(item: GdhBankItem, number: number): Question {
  // Đảo thứ tự 4 phương án A/B/C/D nhưng giữ nguyên ánh xạ đáp án đúng
  const order = shuffled([0, 1, 2, 3] as const)
  const options: Option[] = order.map((origIdx, pos) => ({
    key: KEYS[pos],
    text: item.options[origIdx],
  }))
  const answer = KEYS[order.indexOf(item.answer)]
  return {
    id: item.id,
    srcId: item.id,
    number,
    type: 'trac-nghiem',
    prompt: item.prompt,
    options,
    answer,
    explanation: item.explanation,
    points: 0.25,
  }
}

async function importChapter(ch: GdhChapter): Promise<GdhBankItem[]> {
  switch (ch) {
    case 1:
      return (await import('./chuong-1.json')).default as GdhBankItem[]
    case 2:
      return (await import('./chuong-2.json')).default as GdhBankItem[]
    case 3:
      return (await import('./chuong-3.json')).default as GdhBankItem[]
    case 4:
      return (await import('./chuong-4.json')).default as GdhBankItem[]
    case 5:
      return (await import('./chuong-5.json')).default as GdhBankItem[]
  }
}

/** Tải kho câu hỏi Giáo dục học theo id card, rút 40 câu phân tầng độ khó và đảo cả câu hỏi lẫn đáp án. */
export async function loadGdhExam(id: string): Promise<Exam> {
  const card = CARD_BY_ID.get(id)
  if (!card) throw new Error('Không tìm thấy bộ đề Giáo dục học.')

  const banks = await Promise.all(card.chapters.map((ch) => importChapter(ch)))
  let selected: GdhBankItem[] = []

  if (card.chapters.length === 1) {
    // 1 chương: 40% NB (16), 35% TH (14), 25% VD (10)
    selected = pickByLevel(banks[0], { nb: 16, th: 14, vd: 10 })
  } else {
    // 5 chương tổng hợp: mỗi chương 8 câu, tổng đúng 16 NB + 14 TH + 10 VD
    const bonusChapter = Math.floor(Math.random() * banks.length)
    banks.forEach((bank, idx) => {
      const quotas: Record<GdhLevel, number> =
        idx === bonusChapter ? { nb: 4, th: 2, vd: 2 } : { nb: 3, th: 3, vd: 2 }
      selected.push(...pickByLevel(bank, quotas))
    })
  }

  const questions = shuffled(selected).map((item, idx) => toQuestion(item, idx + 1))

  return {
    id: card.id,
    title: card.title,
    subject: card.subject,
    grade: card.grade,
    school: card.school,
    year: '2025 – 2026',
    term: 'Cuối kỳ',
    durationMinutes: 0,
    interactive: true,
    sections: [
      {
        id: `${card.id}-s1`,
        title: 'PHẦN I. TRẮC NGHIỆM (40 CÂU)',
        points: 10,
        questions,
      },
    ],
    author: 'Ngân hàng Giáo dục học',
    createdAt: '2026-11-29T00:00:00.000Z',
    views: 0,
    likes: 0,
    shared: true,
    settings: {
      noTimeLimit: true,
      instantFeedback: true,
      shuffleQuestions: false,
      showScore: true,
      poolId: card.id,
    },
  }
}
