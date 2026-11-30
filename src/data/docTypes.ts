/**
 * Mô hình tài liệu đề thi — dùng chung cho AI sinh đề, editor rich-text và xuất Word.
 * Một đề là một danh sách block có thứ tự, mỗi block có `type` riêng.
 */

/* ------------------------------------------------------------------ *
 * Rich text — văn bản có định dạng inline
 * ------------------------------------------------------------------ */

export type MarkType =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'sub'
  | 'super'
  | 'highlight'
  | 'textStyle'
  | 'boxed'

export interface Mark {
  type: MarkType
  /** Với 'textStyle': { fontFamily?, fontSize?, color?, highlight? } */
  attrs?: Record<string, unknown>
}

/** Một đoạn văn bản liền nhau dùng chung một bộ mark. */
export interface Span {
  text: string
  marks?: Mark[]
  /** ảnh chèn trong dòng (node `image` của trình soạn): span này có `text` rỗng. `src` là đường dẫn R2 hoặc data URL */
  image?: { src: string; alt?: string; width?: number; /** JSON PlotSpec của ảnh đồ thị */ plot?: string }
}

/**
 * Nội dung văn bản của một block/đoạn con.
 * `string` = văn bản thuần (tương thích ngược với dữ liệu cũ), `Span[]` = rich text.
 */
export type RichText = string | Span[]

/** Thuộc tính định dạng cấp đoạn (tương ứng pPr của Word). */
export interface FormatAttrs {
  /** Dòng chấm để học sinh làm bài, tự kéo hết bề ngang đoạn. */
  answerLine?: boolean
  align?: 'left' | 'center' | 'right' | 'justify'
  /** hướng viết: trái→phải hoặc phải→trái (RTL) */
  dir?: 'ltr' | 'rtl'
  lineHeight?: number
  indentLeft?: number
  indentFirstLine?: number
  spaceBefore?: number
  spaceAfter?: number
  borders?: 'top' | 'bottom' | 'left' | 'right' | 'box' | 'none'
  shading?: string
}

export type BlockType =
  | 'header'
  | 'title'
  | 'meta'
  | 'student'
  | 'heading'
  | 'paragraph'
  | 'bullets'
  | 'grid'
  | 'question'
  | 'essay'
  | 'answerKey'
  | 'rubric'
  | 'pageBreak'
  | 'divider'
  | 'table'
  | 'toc'
  | 'columns'

export interface HeaderBlock {
  type: 'header'
  left: RichText
  right: RichText
}

export interface TitleBlock {
  type: 'title'
  text: RichText
  format?: FormatAttrs
}

export interface MetaBlock {
  type: 'meta'
  rows: Array<[string, RichText]>
}

export interface StudentBlock {
  type: 'student'
  text: RichText
  format?: FormatAttrs
}

export interface HeadingBlock {
  type: 'heading'
  text: RichText
  level?: 1 | 2 | 3
  format?: FormatAttrs
}

export interface ParagraphBlock {
  type: 'paragraph'
  text: RichText
  format?: FormatAttrs
}

export interface BulletsBlock {
  type: 'bullets'
  items: RichText[]
  /** đánh số 1, 2, 3… thay vì gạch đầu dòng */
  ordered?: boolean
  /** cấp lồng của từng mục (0–2), cùng độ dài với `items`; bỏ qua nếu không có */
  levels?: number[]
  format?: FormatAttrs
}

/** Lưới nhiều cột — xếp nội dung ngắn cạnh nhau (ý nhỏ, hình, đáp án phụ). */
export interface GridBlock {
  type: 'grid'
  /** số cột, 2 hoặc 3 */
  cols: 2 | 3
  cells: RichText[]
  format?: FormatAttrs
}

export interface QuestionBlock {
  type: 'question'
  no: number
  /**
   * Dạng câu (đề tốt nghiệp THPT từ 2025): 'mcq' = trắc nghiệm 4 phương án A–D (mặc định);
   * 'tf' = đúng/sai, 4 ý a) b) c) d) nằm trong `options` (nhãn chữ thường);
   * 'short' = trả lời ngắn, không có `options`, đáp án là một số tối đa 4 ký tự.
   * Số câu `no` đánh liên tục cho cả ba dạng để khối đáp án khớp được.
   */
  kind?: 'mcq' | 'tf' | 'short'
  text: RichText
  /** ảnh đứng cạnh đề bài (bảng 2 ô) thay vì riêng một dòng; ảnh nằm trong `text` là span có `image` */
  imagePosition?: 'left' | 'right'
  options: Array<{ label: string; text: RichText; format?: FormatAttrs }>
  /** định dạng cho prompt (câu hỏi); format cho từng option nằm trong options[i] */
  format?: FormatAttrs
}

export interface EssayBlock {
  type: 'essay'
  no: number
  text: RichText
  /** ảnh đứng cạnh đề bài (bảng 2 ô) thay vì riêng một dòng; ảnh nằm trong `text` là span có `image` */
  imagePosition?: 'left' | 'right'
  score: number
  sub?: RichText[]
  format?: FormatAttrs
}

export interface AnswerKeyBlock {
  type: 'answerKey'
  items: Array<{ no: number; answer: RichText }>
}

export interface RubricBlock {
  type: 'rubric'
  title?: RichText
  items: Array<{ label: string; text: RichText }>
}

export interface PageBreakBlock {
  type: 'pageBreak'
}

export interface DividerBlock {
  type: 'divider'
}

/** Khối chia 2–3 cột: mỗi cột là các dòng chữ (xuống dòng bằng 
) */
export interface ColumnsBlock {
  type: 'columns'
  cols: RichText[]
}

/** Mục lục tự động: liệt kê các khối heading phía sau, kèm số trang */
export interface TocBlock {
  type: 'toc'
}

export interface TableCellData {
  text: RichText
  header?: boolean
  colSpan?: number
  rowSpan?: number
  align?: 'left' | 'center' | 'right' | 'justify'
  /** căn lề riêng từng dòng khi các dòng trong cùng ô căn khác nhau */
  lineAligns?: Array<'left' | 'center' | 'right' | 'justify' | null>
  shading?: string
  format?: FormatAttrs
}

export interface TableBlock {
  type: 'table'
  rows: TableCellData[][]
  colWidths?: number[]
  format?: FormatAttrs
}

export type ExamBlock =
  | HeaderBlock
  | TitleBlock
  | MetaBlock
  | StudentBlock
  | HeadingBlock
  | ParagraphBlock
  | BulletsBlock
  | GridBlock
  | QuestionBlock
  | EssayBlock
  | AnswerKeyBlock
  | RubricBlock
  | PageBreakBlock
  | DividerBlock
  | TableBlock
  | TocBlock
  | ColumnsBlock

/** Loại tài liệu — quyết định icon hiển thị trên tab và thẻ loại ở trang bắt đầu. */
export type DocKind = 'exam' | 'slide' | 'board'

export interface ExamDoc {
  id: string
  title: string
  /** loại tài liệu — mặc định 'exam' (đề thi) */
  kind?: DocKind
  subject: string
  grade: string
  term: string
  schoolYear: string
  duration: string
  unit: string
  authority: string
  blocks: ExamBlock[]
  /** đề tạo online đăng lên cộng đồng: giữ nguyên đề tương tác (kèm cài đặt), `blocks` để trống */
  online?: import('@/data/types').Exam
  /** tiêu đề hiển thị trên tab */
  createdAt: string
  updatedAt: string
}

export const uid = () => Math.random().toString(36).slice(2, 10)

export function emptyDoc(overrides: Partial<ExamDoc> = {}): ExamDoc {
  const now = new Date().toISOString()
  return {
    id: uid(),
    title: 'Đề thi mới',
    subject: 'Toán',
    grade: 'Lớp 9',
    term: 'Giữa kỳ I',
    schoolYear: '2025 – 2026',
    duration: '90 phút',
    unit: 'TRƯỜNG THCS …',
    authority: 'UBND XÃ/PHƯỜNG …',
    blocks: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}
