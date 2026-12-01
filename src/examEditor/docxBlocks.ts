/**
 * Xuất tài liệu đề (ExamDoc) ra Word .docx thật (OOXML, thư viện `docx`).
 * Bố cục bám bản HTML ở `exportBlocks.ts` (A4, lề 1,8 × 1,6 cm, Times New Roman 13pt, phương án 2 cột bằng bảng).
 *
 * Công thức `$…$` / `$$…$$` thành equation Word (xem `lib/latexMath.ts`).
 */
import { answerParagraph } from '@/lib/answerSpace'
import { isCodeSpan, splitExamInline } from '@/lib/examCode'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  ImageRun,
  LevelFormat,
  Math as OMath,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  Tab,
  TableOfContents,
  TabStopType,
  VerticalAlign,
  WidthType,
  type IParagraphOptions,
  type IRunOptions,
  type ParagraphChild,
} from 'docx'
import type { ExamBlock, ExamDoc, FormatAttrs, RichText, Span } from '@/data/docTypes'
import type { SummaryAnswerData } from '@/lib/shuffleExam'
import { latexToMath } from '@/lib/latexMath'
import { toDataUrl } from '@/lib/mediaStore'
import { estimateChoiceCols } from './choiceCols'
import type { BandSetup, PageNumberSetup } from './pageSetup'
import { splitRichLines } from './convert'
import { TF_PARTS, groupAnswers, gridRows, tfParts } from '@/lib/answerKey'

/** Các tuỳ chọn của `docx` đều readonly; ta dựng dần nên cần bản ghi được. */
type Mut<T> = { -readonly [K in keyof T]: T[K] }

const PX = 15 // 1 px (96 dpi) = 15 twips
const PAGE_W = 11906
const PAGE_H = 16838
const MARGIN_V = 1020 // 1,8 cm
const MARGIN_H = 907 // 1,6 cm
const CONTENT_W = PAGE_W - 2 * MARGIN_H
const OPT_INDENT = 22 * PX
const SIZE = 26 // nửa điểm: 13pt

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const NO_BORDERS = { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER }
const LINE = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const BOX = { top: LINE, bottom: LINE, left: LINE, right: LINE }

interface Base {
  bold?: boolean
  italics?: boolean
  size?: number
  /** chữ hoa như `text-transform: uppercase` của bản HTML */
  caps?: boolean
}

const hex = (c: unknown): string | undefined => {
  const m = typeof c === 'string' ? c.match(/^#?([0-9a-f]{6})$/i) : null
  return m ? m[1].toUpperCase() : undefined
}

/** '14pt' / '18px' / '14' → nửa điểm. */
function halfPoints(v: unknown): number | undefined {
  const m = String(v ?? '').match(/^([\d.]+)\s*(pt|px)?$/i)
  if (!m) return undefined
  const n = Number(m[1])
  return Math.round(m[2]?.toLowerCase() === 'px' ? n * 1.5 : n * 2)
}


/* ---------------------------- ảnh trong dòng ---------------------------- */

type ImgType = 'png' | 'jpg' | 'gif'
interface Decoded {
  type: ImgType
  data: Uint8Array
  w: number
  h: number
}

/** Đọc kích thước thật từ đầu file PNG / JPEG / GIF; định dạng khác (WebP, SVG…) trả null. */
function decodeImage(src: string): Decoded | null {
  const m = src.match(/^data:image\/[a-z+.-]+;base64,(.+)$/i)
  if (!m) return null
  let bin: string
  try {
    bin = atob(m[1])
  } catch {
    return null
  }
  const d = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  if (d.length > 24 && d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) {
    const v = new DataView(d.buffer)
    return { type: 'png', data: d, w: v.getUint32(16), h: v.getUint32(20) }
  }
  if (d.length > 10 && d[0] === 0x47 && d[1] === 0x49 && d[2] === 0x46) {
    return { type: 'gif', data: d, w: d[6] | (d[7] << 8), h: d[8] | (d[9] << 8) }
  }
  if (d.length > 4 && d[0] === 0xff && d[1] === 0xd8) {
    let i = 2
    while (i + 9 < d.length) {
      if (d[i] !== 0xff) {
        i++
        continue
      }
      const mk = d[i + 1]
      if (mk === 0xff) {
        i++
        continue
      }
      if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) {
        return { type: 'jpg', data: d, w: (d[i + 7] << 8) | d[i + 8], h: (d[i + 5] << 8) | d[i + 6] }
      }
      i += 2 + ((d[i + 2] << 8) | d[i + 3])
    }
  }
  return null
}

const IMG_MAX_PX = 672 // bề rộng vùng chữ (CONTENT_W / PX)
const IMG_DEFAULT_MAX_PX = 529 // ~14 cm

function imageRun(img: NonNullable<Span['image']>): ParagraphChild[] {
  const dec = decodeImage(img.src)
  if (!dec || !dec.w || !dec.h) return []
  let w = img.width && img.width > 0 ? Math.min(img.width, IMG_MAX_PX) : Math.min(dec.w, IMG_DEFAULT_MAX_PX)
  let h = (w * dec.h) / dec.w
  if (h > 900) {
    h = 900
    w = (h * dec.w) / dec.h
  }
  return [new ImageRun({ type: dec.type, data: dec.data, transformation: { width: Math.round(w), height: Math.round(h) }, altText: { name: 'image', description: img.alt ?? '', title: img.alt ?? '' } })]
}

/**
 * Nạp trước mọi ảnh trong tài liệu: `src` dạng `/api/files/...` → data URL (bước async), để `buildDocx` vẫn đồng bộ.
 * Ảnh không đọc được thì bỏ, không làm hỏng file.
 */
export async function inlineDocImages<T>(value: T): Promise<T> {
  if (Array.isArray(value)) return (await Promise.all(value.map((v) => inlineDocImages(v)))) as T
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(o)) {
      if (k === 'image' && v && typeof v === 'object' && typeof (v as { src?: unknown }).src === 'string' && 'text' in o) {
        const img = v as NonNullable<Span['image']>
        try {
          let src: string | undefined
          if (typeof img.plot === 'string' && img.plot.includes('"table"')) {
            const { renderStoredMathTable } = await import('@/lib/table')
            const table = renderStoredMathTable(img.plot)
            if (table) {
              try {
                const { svgToPng } = await import('@/lib/plot')
                const { svg, width, height } = table
                src = await svgToPng(svg, width, height)
              } catch {
                // Nếu không vẽ được, thử dùng ảnh đã lưu.
              }
            }
          }
          out[k] = { ...img, src: src ?? await toDataUrl(img.src) }
        } catch {
          // bỏ ảnh
        }
      } else out[k] = await inlineDocImages(v)
    }
    return out as T
  }
  return value
}

function spanRuns(s: Span, base: Base): ParagraphChild[] {
  if (s.image) return imageRun(s.image)
  const opts: Mut<IRunOptions> = {
    bold: base.bold,
    italics: base.italics,
    size: base.size,
    allCaps: base.caps,
  }
  for (const m of s.marks ?? []) {
    const a = m.attrs ?? {}
    switch (m.type) {
      case 'bold':
        opts.bold = true
        break
      case 'italic':
        opts.italics = true
        break
      case 'underline':
        opts.underline = {}
        break
      case 'strike':
        opts.strike = true
        break
      case 'sub':
        opts.subScript = true
        break
      case 'super':
        opts.superScript = true
        break
      case 'boxed':
        opts.border = { ...LINE, space: 1 }
        break
      case 'highlight':
        opts.shading = { type: ShadingType.CLEAR, color: 'auto', fill: hex(a.color) ?? 'FFF3A3' }
        break
      case 'textStyle': {
        const font = typeof a.fontFamily === 'string' ? a.fontFamily.split(',')[0].replace(/["']/g, '').trim() : undefined
        if (font) opts.font = font
        const size = halfPoints(a.fontSize)
        if (size) opts.size = size
        const color = hex(a.color)
        if (color) opts.color = color
        break
      }
    }
  }
  // công thức tách riêng thành equation; '\n' trong chữ thường thành xuống dòng mềm
  const out: ParagraphChild[] = []
  let at = 0
  const text = (t: string, keepTab = true) => {
    if (!t) return
    t.split('\n').forEach((line, i) => {
      if (!keepTab || !line.includes('\t')) {
        out.push(new TextRun({ ...opts, text: line, break: i > 0 ? 1 : undefined }))
        return
      }
      line.split('\t').forEach((part, j) => {
        if (j > 0) out.push(new TextRun({ ...opts, children: [new Tab()] }))
        if (part || (j === 0 && i > 0)) out.push(new TextRun({ ...opts, text: part, break: i > 0 && j === 0 ? 1 : undefined }))
      })
    })
  }
  if (isCodeSpan(s)) {
    text(s.text.replace(/\t/g, '    '), false)
    return out
  }
  for (const m of s.text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)) {
    text(s.text.slice(at, m.index))
    out.push(new OMath({ children: latexToMath(m[1] ?? m[2]) }))
    at = m.index + m[0].length
  }
  text(s.text.slice(at))
  return out
}

/** Rich text → các run; `string` và mảng trộn string + span đều nhận. */
function runs(rt: RichText, base: Base = {}): ParagraphChild[] {
  const spans: Span[] = typeof rt === 'string' ? [{ text: rt }] : (rt as Array<Span | string>).map((s) => (typeof s === 'string' ? { text: s } : s))
  return spans.flatMap(splitExamInline).flatMap((s) => spanRuns(s, base))
}

const ALIGN = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.BOTH,
} as const

/** FormatAttrs → thuộc tính đoạn (căn lề, giãn dòng, thụt lề, khoảng cách, viền, nền). */
function fmtOpts(f: FormatAttrs | undefined): IParagraphOptions {
  if (!f) return {}
  const o: Mut<IParagraphOptions> = {}
  if (f.align) o.alignment = ALIGN[f.align]
  if (f.dir === 'rtl') o.bidirectional = true
  const spacing: Mut<NonNullable<IParagraphOptions['spacing']>> = {}
  if (f.lineHeight != null) spacing.line = Math.round(f.lineHeight * 240)
  if (f.spaceBefore != null) spacing.before = f.spaceBefore * PX
  if (f.spaceAfter != null) spacing.after = f.spaceAfter * PX
  if (Object.keys(spacing).length) o.spacing = spacing
  const indent: Mut<NonNullable<IParagraphOptions['indent']>> = {}
  if (f.indentLeft != null) indent.left = f.indentLeft * PX
  if (f.indentFirstLine != null) indent.firstLine = f.indentFirstLine * PX
  if (Object.keys(indent).length) o.indent = indent
  const fill = hex(f.shading)
  if (fill) o.shading = { type: ShadingType.CLEAR, color: 'auto', fill }
  if (f.borders && f.borders !== 'none') {
    const b = { style: BorderStyle.SINGLE, size: 4, color: '000000', space: 1 }
    o.border = f.borders === 'box' ? { top: b, bottom: b, left: b, right: b } : { [f.borders]: b }
  }
  if (f.answerLine) {
    o.border = { bottom: { style: BorderStyle.DOTTED, size: 4, color: '000000', space: 1 } }
    o.spacing = { ...o.spacing, line: Math.round((f.lineHeight ?? 1.65) * 240) }
  }
  return o
}

/** Có ảnh (hoặc xuống dòng mềm) thì căn trái: căn đều sẽ giãn cả dòng đứng trước chỗ ngắt. */
const hasImage = (rt: RichText) => typeof rt !== 'string' && (rt as Array<Span | string>).some((s) => typeof s !== 'string' && s.image)
const multiline = (rt: RichText) => (typeof rt === 'string' ? [rt] : rt)
  .some((s) => (typeof s === 'string' ? s : s.text).includes('\n'))
const justify = (rt: RichText) => (hasImage(rt) || multiline(rt) ? AlignmentType.LEFT : AlignmentType.BOTH)

/** Tách ảnh khỏi đề bài để đặt vào ô bên cạnh (chỉ khi imagePosition là left/right). */
function sideImage(text: RichText, pos: 'left' | 'right' | undefined) {
  if (!pos || typeof text === 'string') return null
  const spans = text as Array<Span | string>
  const imgs = spans.filter((s): s is Span => typeof s !== 'string' && !!s.image && !!decodeImage(s.image.src))
  if (!imgs.length) return null
  return { pos, imgs, rest: spans.filter((s) => !imgs.includes(s as Span)) as RichText }
}

/** Ảnh đứng đầu đề bài (trước mọi chữ): tách ra đặt dòng riêng phía trên "Câu N." — khớp trình soạn */
function leadImage(text: RichText) {
  if (typeof text === 'string') return null
  const spans = text as Array<Span | string>
  const at = spans.findIndex((s) => (typeof s === 'string' ? s.trim() !== '' : !s.image && s.text.trim() !== ''))
  if (at <= 0) return null
  const imgs = spans.slice(0, at).filter((s): s is Span => typeof s !== 'string' && !!s.image && !!decodeImage(s.image.src))
  return imgs.length ? { imgs, rest: spans.slice(at) as RichText } : null
}

/** Ảnh đứng cuối đề bài (sau mọi chữ): tách ra đoạn riêng căn giữa, trước phương án — khớp trình soạn */
function trailImage(text: RichText) {
  if (typeof text === 'string') return null
  const spans = text as Array<Span | string>
  let at = spans.length
  while (at > 0) {
    const s = spans[at - 1]
    if (typeof s === 'string' ? s.trim() !== '' : !s.image && s.text.trim() !== '') break
    at--
  }
  if (at === 0 || at === spans.length) return null
  const imgs = spans.slice(at).filter((s): s is Span => typeof s !== 'string' && !!s.image && !!decodeImage(s.image.src))
  return imgs.length ? { imgs, rest: spans.slice(0, at) as RichText } : null
}

/** Bảng 2 ô không viền: đề bài một bên, ảnh một bên. */
function sideTable(pos: 'left' | 'right', textParas: Paragraph[], imgs: Span[]) {
  const px = Math.min(Math.max(...imgs.map((s) => s.image?.width ?? 0), 1) || 1, IMG_MAX_PX)
  const imgW = Math.min(Math.round(px * PX) + 200, Math.round(CONTENT_W * 0.5))
  const imgCell = plainCell(imgW, imgs.map((s) => para(imageRun(s.image!), { alignment: AlignmentType.CENTER })))
  const txt = plainCell(CONTENT_W - imgW, textParas)
  const [a, b, wa, wb] = pos === 'left' ? [imgCell, txt, imgW, CONTENT_W - imgW] : [txt, imgCell, CONTENT_W - imgW, imgW]
  return borderless([new TableRow({ children: [a, b] })], [wa, wb])
}

const para = (children: ParagraphChild[], o: IParagraphOptions = {}) => new Paragraph({ ...o, children })

/** Ô bảng không viền; mỗi dòng (`\n`) của rich text là một đoạn riêng. */
function plainCell(width: number, lines: Paragraph[]) {
  return new TableCell({ width: { size: width, type: WidthType.DXA }, borders: NO_BORDERS, children: lines.length ? lines : [para([])] })
}

function borderless(rows: TableRow[], widths: number[], indent = 0) {
  return new Table({
    rows,
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    indent: { size: indent, type: WidthType.DXA },
    borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
  })
}

const chunk = <T>(arr: T[], n: number): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

const fmt = (n: number) => n.toLocaleString('vi-VN', { minimumFractionDigits: n % 1 === 0 ? 0 : 1, maximumFractionDigits: 1 })

interface Ctx {
  q: number
  essay: number
  /** mỗi danh sách đánh số một `instance` riêng để bắt đầu lại từ 1 */
  lists: number
  contentW: number
}

type Out = Paragraph | Table | TableOfContents

function blockToDocx(b: ExamBlock, ctx: Ctx): Out[] {
  switch (b.type) {
    case 'header': {
      const cell = (rt: RichText, w: number) =>
        plainCell(
          w,
          splitRichLines(rt).map((line) => para(runs(line, { bold: true, size: 23 }), { alignment: AlignmentType.CENTER })),
        )
      const left = Math.round(CONTENT_W * 0.31)
      return [borderless([new TableRow({ children: [cell(b.left, left), cell(b.right, CONTENT_W - left)] })], [left, CONTENT_W - left]), para([], { spacing: { after: 90 } })]
    }

    case 'columns': {
      const n = Math.max(1, b.cols.length)
      const w = Math.floor(ctx.contentW / n)
      const widths = b.cols.map(() => w)
      return [
        borderless([new TableRow({ children: b.cols.map((rt) => plainCell(w, splitRichLines(rt).map((line) => para(runs(line, { size: SIZE }))))) })], widths),
        para([], { spacing: { after: 90 } }),
      ]
    }

    case 'title':
      return [para(runs(b.text, { bold: true, size: 30, caps: true }), { alignment: AlignmentType.CENTER, spacing: { after: 90 }, ...fmtOpts(b.format) })]

    case 'meta':
      return [
        para(
          b.rows.flatMap(([k, v], i) => [
            ...(i ? [new TextRun({ text: '  •  ', size: 24 })] : []),
            new TextRun({ text: `${k}: `, bold: true, size: 24 }),
            ...runs(v, { size: 24 }),
          ]),
          { alignment: AlignmentType.CENTER, spacing: { after: 60 } },
        ),
      ]

    case 'student':
      return [para(runs(b.text, { size: 25 }), { spacing: { before: 120, after: 150 }, ...fmtOpts(b.format) })]

    case 'heading': {
      const level = b.level ?? 1
      return [
        para(runs(b.text, { bold: true, size: level === 1 ? 26 : 25, caps: level !== 3 }), {
          alignment: level === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { before: level === 1 ? 240 : 180, after: 120 },
          keepNext: true,
          // để trường mục lục của Word nhận ra đề mục
          outlineLevel: level - 1,
          ...fmtOpts(b.format),
        }),
      ]
    }

    case 'paragraph': {
      const normalized = answerParagraph(b.text, b.format)
      return [para(runs(normalized.text), { alignment: justify(b.text), spacing: { after: 90 }, ...fmtOpts(normalized.format), ...(multiline(b.text) && b.format?.align === 'justify' ? { alignment: AlignmentType.LEFT } : {}) })]

    }
    case 'bullets': {
      const instance = ++ctx.lists
      return b.items.map((item, n) =>
        para(runs(item), {
          numbering: { reference: b.ordered ? 'ord' : 'bul', level: Math.min(b.levels?.[n] ?? 0, 2), instance },
          ...fmtOpts(b.format),
        }),
      )
    }

    case 'grid': {
      const cols = b.cols || 2
      const w = Math.floor(CONTENT_W / cols)
      return [
        borderless(
          chunk(b.cells, cols).map(
            (row) => new TableRow({ children: Array.from({ length: cols }, (_, i) => plainCell(w, row[i] != null ? [para(runs(row[i]), fmtOpts(b.format))] : [])) }),
          ),
          Array(cols).fill(w),
        ),
      ]
    }

    case 'question': {
      ctx.q += 1
      const side = sideImage(b.text, b.imagePosition)
      const lead = side ? null : leadImage(b.text)
      const trail = side || lead ? null : trailImage(b.text)
      const headText = side ? side.rest : lead ? lead.rest : trail ? trail.rest : b.text
      const pre: Out[] = lead ? [para(lead.imgs.flatMap((s) => imageRun(s.image!)), { spacing: { before: 120 }, keepNext: true, ...fmtOpts(b.format) })] : []
      const headPara = para([new TextRun({ text: `Câu ${ctx.q}. `, bold: true }), ...runs(headText)], {
        alignment: justify(headText),
        spacing: { before: 120, after: 45 },
        keepNext: true,
        ...fmtOpts(b.format),
        ...(multiline(headText) && b.format?.align === 'justify' ? { alignment: AlignmentType.LEFT } : {}),
      })
      const trailParas = trail
        ? [para(trail.imgs.flatMap((s) => imageRun(s.image!)), { alignment: AlignmentType.CENTER, spacing: { after: 45 }, keepNext: true })]
        : []
      const head: Out = side ? sideTable(side.pos, [headPara], side.imgs) : headPara
      // trả lời ngắn: 4 ô trống điền đáp số
      if (b.kind === 'short') {
        const box = 28 * PX
        return [
          ...pre,
          head,
          ...trailParas,
          new Table({
            rows: [
              new TableRow({
                height: { value: box, rule: HeightRule.EXACT },
                children: Array.from({ length: 4 }, () => new TableCell({ width: { size: box, type: WidthType.DXA }, borders: BOX, children: [para([])] })),
              }),
            ],
            width: { size: box * 4, type: WidthType.DXA },
            columnWidths: Array(4).fill(box),
            layout: TableLayoutType.FIXED,
            indent: { size: OPT_INDENT, type: WidthType.DXA },
          }),
          para([], { spacing: { after: 60 } }),
        ]
      }
      if (!b.options.length) return [...pre, head, ...trailParas]
      // đúng/sai: mỗi ý một dòng, nhãn "a)"; trắc nghiệm: 4/3/2/1 cột theo độ dài như trên màn hình, nhãn "A."
      const tf = b.kind === 'tf'
      const cols = tf ? 1 : estimateChoiceCols(b.options.map((o) => o.text), (ctx.contentW - OPT_INDENT) / 20, 1.2)
      // xếp cột bằng điểm dừng tab (không dùng bảng): mở trong Word không hiện lưới / tay nắm bảng
      const w = Math.floor((ctx.contentW - OPT_INDENT) / cols)
      const item = (o: (typeof b.options)[number]) => [new TextRun({ text: `${o.label}${tf ? ')' : '.'} `, bold: true }), ...runs(o.text)]
      const lines = chunk(b.options, cols).map((row, r, all) => {
        const last = r === all.length - 1
        const spacing = { after: last ? 90 : 30 }
        if (cols === 1) return para(item(row[0]), { ...fmtOpts(row[0].format), indent: { left: OPT_INDENT }, spacing })
        return para(
          row.flatMap((o, i) => (i ? [new TextRun({ children: [new Tab()] }), ...item(o)] : item(o))),
          {
            indent: { left: OPT_INDENT },
            tabStops: Array.from({ length: cols - 1 }, (_, i) => ({ type: TabStopType.LEFT, position: OPT_INDENT + w * (i + 1) })),
            spacing,
          },
        )
      })
      return [...pre, head, ...trailParas, ...lines]
    }

    case 'essay': {
      ctx.essay += 1
      const side = sideImage(b.text, b.imagePosition)
      const lead = side ? null : leadImage(b.text)
      const trail = side || lead ? null : trailImage(b.text)
      const headText = side ? side.rest : lead ? lead.rest : trail ? trail.rest : b.text
      const pre: Out[] = lead ? [para(lead.imgs.flatMap((s) => imageRun(s.image!)), { spacing: { before: 120 }, keepNext: true, ...fmtOpts(b.format) })] : []
      const headPara = para([new TextRun({ text: `Bài ${ctx.essay}${b.score ? ` (${fmt(b.score)} điểm)` : ''}. `, bold: true }), ...runs(headText)], {
        alignment: justify(headText),
        spacing: { before: 120, after: 45 },
        keepNext: !!trail,
        ...fmtOpts(b.format),
        ...(multiline(headText) && b.format?.align === 'justify' ? { alignment: AlignmentType.LEFT } : {}),
      })
      const out: Out[] = [...pre, side ? sideTable(side.pos, [headPara], side.imgs) : headPara]
      if (trail) out.push(para(trail.imgs.flatMap((s) => imageRun(s.image!)), { alignment: AlignmentType.CENTER, spacing: { after: 45 } }))
      for (const s of b.sub ?? []) {
        const normalized = answerParagraph(s)
        out.push(para(runs(normalized.text), { indent: { left: OPT_INDENT }, spacing: { after: 45 }, ...fmtOpts(normalized.format) }))
      }
      return out
    }

    case 'answerKey': {
      // mỗi dạng câu một bảng (như trình soạn): lưới Câu / Đáp án cột đều, đúng/sai có cột a) b) c) d)
      const labelW = 1100
      const cell = (children: ParagraphChild[], width: number, shade = false) =>
        new TableCell({
          width: { size: width, type: WidthType.DXA },
          borders: BOX,
          shading: shade ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' } : undefined,
          children: [para(children, { alignment: AlignmentType.CENTER })],
        })
      const head = (text: string, width = labelW) => cell([new TextRun({ text, bold: true, size: 24 })], width, true)
      const table = (rows: TableRow[], cols: number[]) =>
        new Table({ rows, width: { size: cols.reduce((a, c) => a + c, 0), type: WidthType.DXA }, columnWidths: cols, layout: TableLayoutType.FIXED })
      const out: Array<Paragraph | Table> = [para([], { spacing: { after: 60 } })]
      for (const g of groupAnswers(b.items)) {
        if (g.label) out.push(para([new TextRun({ text: g.label, bold: true, italics: true })], { spacing: { before: 120, after: 60 }, keepNext: true }))
        if (g.kind === 'tf') {
          const w = 1300
          out.push(
            table(
              [
                new TableRow({ children: [head('Câu'), ...TF_PARTS.map((p) => head(p, w))] }),
                ...g.items.map(
                  (it) =>
                    new TableRow({
                      children: [head(String(it.no)), ...tfParts(it.answer).map((v) => cell([new TextRun({ text: v, bold: true, size: 24 })], w))],
                    }),
                ),
              ],
              [labelW, ...TF_PARTS.map(() => w)],
            ),
          )
        } else {
          const { per, rows } = gridRows(g.items)
          const w = Math.floor((CONTENT_W - labelW) / Math.max(per, 6))
          out.push(
            table(
              rows.flatMap((row) => [
                new TableRow({ children: [head('Câu'), ...row.map((c) => cell(c ? [new TextRun({ text: String(c.no), size: 24 })] : [], w))] }),
                new TableRow({ children: [head('Đáp án'), ...row.map((c) => cell(c ? runs(c.answer, { bold: true, size: 24 }) : [], w))] }),
              ]),
              [labelW, ...Array(per).fill(w)],
            ),
          )
        }
      }
      out.push(para([], { spacing: { after: 60 } }))
      return out
    }

    case 'rubric': {
      return [
        ...(b.title ? [para(runs(b.title, { bold: true, size: 25, caps: true }), { spacing: { before: 180, after: 120 }, keepNext: true })] : []),
        // nhãn "1." đã nằm trong dữ liệu, không đánh số tự động nữa (tránh "1. 1.")
        ...b.items.map((i) => para([new TextRun({ text: `${i.label} `, bold: true }), ...runs(i.text)])),
      ]
    }

    case 'pageBreak':
      return [para([new PageBreak()])]

    case 'toc':
      return [
        para(runs('MỤC LỤC', { bold: true, size: 26 }), { alignment: AlignmentType.CENTER, spacing: { after: 120 } }),
        new TableOfContents('Mục lục', { hyperlink: true, useAppliedParagraphOutlineLevel: true, headingStyleRange: '1-3' }),
      ]

    case 'divider':
      return [para([], { border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '999999', space: 1 } }, spacing: { before: 120, after: 120 } })]

    case 'table': {
      const occupied = new Set<string>()
      let maxCols = 0
      b.rows.forEach((row, r) => {
        let cIdx = 0
        for (const c of row) {
          while (occupied.has(`${r},${cIdx}`)) cIdx++
          const cs = c.colSpan ?? 1
          const rs = c.rowSpan ?? 1
          for (let dr = 0; dr < rs; dr++) {
            for (let dc = 0; dc < cs; dc++) occupied.add(`${r + dr},${cIdx + dc}`)
          }
          cIdx += cs
          if (cIdx > maxCols) maxCols = cIdx
        }
      })
      const numCols = Math.max(1, maxCols)
      const totalW = ctx.contentW || CONTENT_W
      const defaultColW = Math.floor(totalW / numCols)
      let columnWidths: number[]
      if (b.colWidths && b.colWidths.length === numCols) {
        const wSum = b.colWidths.reduce((a, x) => a + x, 0) || 1
        columnWidths = b.colWidths.map((w) => Math.floor((w / wSum) * totalW))
        const used = columnWidths.reduce((a, x) => a + x, 0)
        if (columnWidths.length > 0 && used < totalW) columnWidths[columnWidths.length - 1] += totalW - used
      } else {
        columnWidths = Array(numCols).fill(defaultColW)
      }
      occupied.clear()
      const tableRows = b.rows.map((row, r) => {
        let cIdx = 0
        const isHeaderRow = r === 0 && row.length > 0 && row.every((c) => c.header)
        const cells = row.map((c) => {
          while (occupied.has(`${r},${cIdx}`)) cIdx++
          const cs = c.colSpan ?? 1
          const rs = Math.min(c.rowSpan ?? 1, b.rows.length - r)
          for (let dr = 0; dr < rs; dr++) {
            for (let dc = 0; dc < cs; dc++) occupied.add(`${r + dr},${cIdx + dc}`)
          }
          let cellW = 0
          for (let s = 0; s < cs; s++) cellW += columnWidths[cIdx + s] ?? defaultColW
          cIdx += cs
          const lines = splitRichLines(c.text)
          const fill = hex(c.shading)
          const paras = (lines.length ? lines : ['']).map((l, li) => {
            const la = c.lineAligns ? c.lineAligns[li] ?? undefined : c.align
            const alignment =
              la === 'center'
                ? AlignmentType.CENTER
                : la === 'right'
                  ? AlignmentType.RIGHT
                  : la === 'justify'
                    ? AlignmentType.BOTH
                    : AlignmentType.LEFT
            return para(runs(l, { bold: c.header, size: SIZE }), {
              alignment,
              spacing: { before: 20, after: 20, line: 276 },
            })
          })
          return new TableCell({
            width: { size: cellW, type: WidthType.DXA },
            borders: BOX,
            margins: { top: 60, bottom: 60, left: 100, right: 100 },
            shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
            verticalAlign: c.header ? VerticalAlign.CENTER : VerticalAlign.TOP,
            columnSpan: cs > 1 ? cs : undefined,
            rowSpan: rs > 1 ? rs : undefined,
            children: paras,
          })
        })
        return new TableRow({ children: cells, ...(isHeaderRow ? { tableHeader: true } : {}) })
      })
      return [
        new Table({
          rows: tableRows,
          width: { size: totalW, type: WidthType.DXA },
          columnWidths,
          layout: TableLayoutType.FIXED,
        }),
        para([], { spacing: { after: 60 } }),
      ]
    }

    default:
      return []
  }
}

/** lề trang (cm) lấy từ Thiết lập trang của trình soạn */
export type DocxMargins = { top: number; right: number; bottom: number; left: number }
const twip = (cm: number) => Math.round(cm * 567)

export type DocxOpts = { landscape?: boolean; paper?: { w: number; h: number }; margins?: DocxMargins; pageNumber?: PageNumberSetup; header?: BandSetup; footer?: BandSetup }

/**
 * Đầu/chân trang: một đoạn có tab giữa + phải, ô số trang là trường PAGE.
 * Word chỉ cho riêng trang đầu (titlePage) trong một section, nên `from` > 2
 * vẫn chỉ ẩn trang 1; số được dời sao cho trang `from` in đúng `startAt`.
 */
function bandSection(opts: DocxOpts | undefined, contentW: number) {
  const pn = opts?.pageNumber
  // trang 1 = trang đầu, trang 2 đại diện cho mọi trang sau (Word chỉ tách riêng được trang đầu)
  const para = (place: 'top' | 'bottom', page: 1 | 2) => {
    const band = place === 'top' ? opts?.header : opts?.footer
    const text = band?.text.trim() && !(band.skipFirst && page === 1) ? band.text.trim() : ''
    const num = !!pn?.show && (pn.place ?? 'bottom') === place && (page === 2 || pn.from <= 1)
    if (!text && !num) return null
    const runs = (slot: 'left' | 'center' | 'right') => {
      const t = text && band!.align === slot
      const n = num && pn!.align === slot
      return [
        ...(t ? [new TextRun(text + (n ? ' – ' : ''))] : []),
        ...(n ? [new TextRun({ children: [PageNumber.CURRENT] })] : []),
      ]
    }
    const slots = { left: runs('left'), center: runs('center'), right: runs('right') }
    return new Paragraph({
      tabStops: [{ type: TabStopType.CENTER, position: Math.round(contentW / 2) }, { type: TabStopType.RIGHT, position: contentW }],
      children: [...slots.left, new TextRun({ children: [new Tab()] }), ...slots.center, new TextRun({ children: [new Tab()] }), ...slots.right],
    })
  }
  let titlePage = false
  const build = (place: 'top' | 'bottom') => {
    const d = para(place, 2)
    const f = para(place, 1)
    if (!d && !f) return undefined
    const make = (p: Paragraph | null) => (place === 'top' ? new Header({ children: [p ?? new Paragraph({})] }) : new Footer({ children: [p ?? new Paragraph({})] }))
    const differs = !!d !== !!f || (!!pn?.show && pn.from > 1 && (pn.place ?? 'bottom') === place) ||
      !!(place === 'top' ? opts?.header : opts?.footer)?.skipFirst
    if (differs) titlePage = true
    return differs ? { default: make(d), first: make(f) } : { default: make(d) }
  }
  const headers = build('top') as { default: Header; first?: Header } | undefined
  const footers = build('bottom') as { default: Footer; first?: Footer } | undefined
  return { titlePage, start: pn?.show ? Math.max(0, pn.startAt - pn.from + 1) : undefined, headers, footers }
}

export function buildDocx(doc: ExamDoc, opts?: DocxOpts): Document {
  const landscape = !!opts?.landscape
  const m = opts?.margins
  const margin = m
    ? { top: twip(m.top), bottom: twip(m.bottom), left: twip(m.left), right: twip(m.right) }
    : { top: MARGIN_V, bottom: MARGIN_V, left: MARGIN_H, right: MARGIN_H }
  // khổ giấy (cm, đã xoay theo hướng) → twip; thiếu thì A4
  const sw = opts?.paper ? twip(opts.paper.w) : landscape ? PAGE_H : PAGE_W
  const sh = opts?.paper ? twip(opts.paper.h) : landscape ? PAGE_W : PAGE_H
  const contentW = sw - margin.left - margin.right
  const ctx: Ctx = { q: 0, essay: 0, lists: 0, contentW }
  const pn = bandSection(opts, contentW)
  const children = doc.blocks.flatMap((b) => blockToDocx(b, ctx))
  const level = (i: number, format: (typeof LevelFormat)[keyof typeof LevelFormat], text: string) => ({
    level: i,
    format,
    text,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 360 + i * 360, hanging: 360 } } },
  })
  return new Document({
    title: doc.title,
    creator: 'đề rõ',
    // mục lục là trường TOC: Word hỏi cập nhật trường khi mở để điền số trang
    ...(doc.blocks.some((b) => b.type === 'toc') ? { features: { updateFields: true } } : {}),
    styles: { default: { document: { run: { font: 'Times New Roman', size: SIZE }, paragraph: { spacing: { line: 360 } } } } },
    numbering: {
      config: [
        { reference: 'bul', levels: [level(0, LevelFormat.BULLET, '•'), level(1, LevelFormat.BULLET, '–'), level(2, LevelFormat.BULLET, '·')] },
        { reference: 'ord', levels: [level(0, LevelFormat.DECIMAL, '%1.'), level(1, LevelFormat.LOWER_LETTER, '%2.'), level(2, LevelFormat.LOWER_ROMAN, '%3.')] },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: landscape
              ? { width: Math.min(sw, sh), height: Math.max(sw, sh), orientation: PageOrientation.LANDSCAPE }
              : { width: sw, height: sh },
            margin,
            ...(pn.start !== undefined ? { pageNumbers: { start: pn.start } } : {}),
          },
          ...(pn.titlePage ? { titlePage: true } : {}),
        },
        ...(pn.footers ? { footers: pn.footers } : {}),
        ...(pn.headers ? { headers: pn.headers } : {}),
        children: children.length ? children : [para([])],
      },
    ],
  })
}

/** File .docx dạng Blob (trình duyệt). */
export const buildDocxBlob = (doc: ExamDoc, opts?: DocxOpts): Promise<Blob> =>
  inlineDocImages(doc).then((d) => Packer.toBlob(buildDocx(d, opts)))

/** Tạo file Word (.docx) chứa ảnh PNG phiếu trả lời cỡ A4 (≥ 200 dpi). */
export function buildAnswerSheetDocx(code: string, pngDataUrl: string): Document {
  const dec = decodeImage(pngDataUrl)
  const margin = 284 // 0,5 cm
  const w = 750
  const h = dec && dec.w && dec.h ? Math.round((w * dec.h) / dec.w) : 1061
  const children: Out[] = dec
    ? [
        para(
          [
            new ImageRun({
              type: dec.type,
              data: dec.data,
              transformation: { width: w, height: h },
              altText: { name: `phieu-${code}`, description: `Phiếu trả lời mã đề ${code}`, title: `Phiếu trả lời mã đề ${code}` },
            }),
          ],
          { alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 240 } },
        ),
      ]
    : [para([new TextRun({ text: `Phiếu trả lời mã đề ${code}` })])]

  return new Document({
    title: `Phiếu trả lời - Mã ${code}`,
    creator: 'đề rõ',
    sections: [
      {
        properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: margin, bottom: margin, left: margin, right: margin } } },
        children,
      },
    ],
  })
}

export const buildAnswerSheetDocxBlob = (code: string, pngDataUrl: string): Promise<Blob> =>
  Packer.toBlob(buildAnswerSheetDocx(code, pngDataUrl))

/** Tạo file Word (.docx) Bảng đáp án tổng hợp: Bảng 1 theo thứ tự đề gốc, Bảng 2 theo thứ tự từng mã (chấm tay). */
export function buildSummaryDocx(doc: ExamDoc, summary: SummaryAnswerData): Document {
  const cell = (text: string, width: number, shade = false, bold = false) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: BOX,
      shading: shade ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' } : undefined,
      children: [para([new TextRun({ text, bold, size: 22 })], { alignment: AlignmentType.CENTER, spacing: { before: 30, after: 30, line: 260 } })],
    })

  const buildTables = (firstColLabel: string, rows: SummaryAnswerData['byOriginal']) => {
    const out: Out[] = []
    const codeIndices = summary.codes.map((_, i) => i)
    const groups = chunk(codeIndices, 10)
    for (const grp of groups) {
      const firstW = 1500
      const colW = Math.floor((CONTENT_W - firstW) / Math.max(1, grp.length))
      const widths = [firstW, ...grp.map(() => colW)]
      const headerRow = new TableRow({
        tableHeader: true,
        children: [cell(firstColLabel, firstW, true, true), ...grp.map((ci) => cell(`Mã ${summary.codes[ci]}`, colW, true, true))],
      })
      const dataRows = rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            children: [cell(`Câu ${r.no}`, firstW, true, true), ...grp.map((ci) => cell(r.answers[ci] || '?', colW, false, true))],
          }),
      )
      out.push(
        new Table({
          rows: [headerRow, ...dataRows],
          width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
          columnWidths: widths,
          layout: TableLayoutType.FIXED,
        }),
        para([], { spacing: { after: 120 } }),
      )
    }
    return out
  }

  const children: Out[] = [
    para([new TextRun({ text: 'BẢNG ĐÁP ÁN TỔNG HỢP CÁC MÃ ĐỀ', bold: true, size: 28, allCaps: true })], {
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
    }),
    para([new TextRun({ text: `${doc.title}${doc.subject ? ` • Môn: ${doc.subject}` : ''}`, italics: true, size: 24 })], {
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
    }),
    para([new TextRun({ text: '1. Bảng đáp án theo thứ tự câu đề gốc', bold: true, size: 25 })], {
      spacing: { before: 120, after: 80 },
      keepNext: true,
    }),
    ...buildTables('Câu (gốc)', summary.byOriginal),
    para([new TextRun({ text: '2. Bảng đáp án theo thứ tự câu từng mã đề (chấm tay)', bold: true, size: 25 })], {
      spacing: { before: 160, after: 80 },
      keepNext: true,
    }),
    ...buildTables('Câu', summary.byVersion),
  ]

  return new Document({
    title: `${doc.title} - Bảng đáp án tổng hợp`,
    creator: 'đề rõ',
    styles: { default: { document: { run: { font: 'Times New Roman', size: SIZE }, paragraph: { spacing: { line: 300 } } } } },
    sections: [
      {
        properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: MARGIN_V, bottom: MARGIN_V, left: MARGIN_H, right: MARGIN_H } } },
        children,
      },
    ],
  })
}

export const buildSummaryDocxBlob = (doc: ExamDoc, summary: SummaryAnswerData): Promise<Blob> =>
  Packer.toBlob(buildSummaryDocx(doc, summary))
