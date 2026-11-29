export type Subject =
  | 'Toán'
  | 'Ngữ văn'
  | 'Tiếng Việt'
  | 'Tiếng Anh'
  | 'Vật lí'
  | 'Hoá học'
  | 'Sinh học'
  | 'Lịch sử'
  | 'Địa lí'
  | 'Tin học'
  | 'GDKT&PL'
  | 'Giáo dục học'

export type QuestionType = 'trac-nghiem' | 'dung-sai' | 'tra-loi-ngan' | 'tu-luan' | 'tu-luan-dong'

export interface Option {
  key: string
  text: string
}

/** Ảnh của câu hỏi: trên / dưới đề bài (xếp dọc), hoặc bên trái / phải (đề bài cạnh ảnh). */
export interface QuestionImage {
  src: string
  /** thiếu = dưới đề bài */
  position?: 'top' | 'bottom' | 'left' | 'right'
  /** bề rộng hiển thị, % của khung câu hỏi (thiếu = 60) */
  width?: number
  alt?: string
  /** ảnh vẽ bằng tab Công cụ: cấu hình JSON {kind, spec} để mở lại sửa */
  plot?: string
}

export interface Question {
  /** id của câu trong đề gốc trên máy chủ (đề nhập về được đổi id): dùng khi nộp bài để server chấm đúng câu */
  srcId?: string
  id: string
  number: number
  type: QuestionType
  prompt: string
  /** căn lề đề bài lấy từ trang đề (thiếu = trái) */
  align?: 'center' | 'right' | 'justify'
  image?: QuestionImage
  /** trắc nghiệm: phương án A–D; đúng/sai: các ý a) b) c) d) (key là chữ cái thường) */
  options?: Option[]
  /** trắc nghiệm: chữ cái; đúng/sai: chuỗi Đ/S theo thứ tự ý ("ĐSĐS"); trả lời ngắn: con số ("-1,5") */
  answer?: string
  explanation?: string
  points: number
  /** for tự luận / tự luận động: a working + final answer */
  solution?: string[]
  /** id of the bank entry this question came from — lets the AI avoid repeats */
  sourceId?: string
}

export interface Section {
  id: string
  title: string
  points: number
  questions: Question[]
}

/** Cài đặt làm bài của đề tạo online; thiếu = mặc định (có đếm ngược, hiện đáp án sau khi nộp). */
export interface ExamSettings {
  /** true → không đếm ngược và không tự nộp */
  noTimeLimit?: boolean
  /** hiện đúng/sai và giải thích ngay sau khi chọn (trắc nghiệm); dạng khác bấm "Kiểm tra đáp án" */
  instantFeedback?: boolean
  /** đảo thứ tự câu mỗi lượt làm */
  shuffleQuestions?: boolean
  /** mỗi tài khoản chỉ được nộp một lần (bắt đăng nhập, khoá ở server) */
  oneAttempt?: boolean
  /**
   * đề giấu đáp án (không bật instantFeedback, không ở cộng đồng): nộp xong có cho học sinh xem điểm không.
   * Mặc định tắt — điểm số là máy dò đáp án (mỗi lượt chỉ làm một câu, xem điểm là biết đúng sai).
   */
  showScore?: boolean
  /** danh sách lớp, mỗi phần tử một tên theo số thứ tự; có thì học sinh chọn tên thay vì gõ */
  roster?: string[]
  /** đề chỉ-link: trước khi làm chỉ hỏi họ tên, không hỏi lớp và số thứ tự */
  nameOnly?: boolean
  /** id kho đề nguồn (ví dụ bộ Giáo dục học): mỗi lượt Làm lại rút 40 câu mới từ kho */
  poolId?: string
}

export interface Exam {
  id: string
  title: string
  subject: Subject
  grade: string
  school: string
  year: string
  term: string
  durationMinutes: number
  /** true → the exam can be launched as an interactive quiz */
  interactive: boolean
  sections: Section[]
  author: string
  createdAt: string
  views: number
  likes: number
  shared: boolean
  cover?: string
  /** id of the community exam this was copied from — prevents duplicate imports */
  importedFrom?: string
  settings?: ExamSettings
}

export const SUBJECTS: Subject[] = [
  'Toán',
  'Ngữ văn',
  'Tiếng Việt',
  'Tiếng Anh',
  'Vật lí',
  'Hoá học',
  'Sinh học',
  'Lịch sử',
  'Địa lí',
  'Tin học',
  'GDKT&PL',
  'Giáo dục học',
]

export const GRADES = [
  'Lớp 3',
  'Lớp 4',
  'Lớp 5',
  'Lớp 6',
  'Lớp 7',
  'Lớp 8',
  'Lớp 9',
  'Lớp 10',
  'Lớp 11',
  'Lớp 12',
  'Đại học',
]

export const TYPE_LABEL: Record<QuestionType, string> = {
  'trac-nghiem': 'Trắc nghiệm',
  'dung-sai': 'Đúng/Sai',
  'tra-loi-ngan': 'Trả lời ngắn',
  'tu-luan': 'Tự luận',
  'tu-luan-dong': 'Tự luận động',
}

export function totalPoints(exam: Exam): number {
  return exam.sections.reduce((sum, s) => sum + s.questions.reduce((n, q) => n + q.points, 0), 0)
}

export function questionCount(exam: Exam): number {
  return exam.sections.reduce((sum, s) => sum + s.questions.length, 0)
}

export function flatQuestions(exam: Exam): Question[] {
  return exam.sections.flatMap((s) => s.questions)
}
