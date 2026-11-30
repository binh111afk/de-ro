import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { AiMascot, mascotPose } from '../src/components/AiMascot'

const cases = {
  research: ['Đọc đề', 'Đọc nguồn', 'Tìm trên web', 'Tìm kiếm & nghiên cứu', 'Xem phần cần sửa'],
  think: ['Suy nghĩ', 'Suy luận', 'Phân tích yêu cầu', 'Đang kiểm tra đáp án…', 'Đang rà soát lại đề…', 'Đang chờ…'],
  write: ['Viết đề', 'Viết slide', 'Lập dàn ý', 'Dựng slide giữ nguyên văn', 'Chuẩn bị nét vẽ', 'Vẽ lên bảng', 'Đưa vào đề', 'Sửa hình vẽ lỗi', 'Đang hoàn thiện…', 'Chuẩn bị thay đổi', 'Cập nhật đề', 'Cập nhật bảng'],
  answer: ['Trả lời', 'Trả lời câu hỏi', 'Đang soạn câu trả lời…'],
} as const

for (const [pose, labels] of Object.entries(cases)) {
  for (const label of labels) {
    assert.equal(mascotPose(label), pose, label)
    const html = renderToStaticMarkup(AiMascot({ label }))
    assert.ok(html.includes(`ai-mascot-${pose}.svg`), label)
    assert.ok(html.includes('aria-hidden="true"'), label)
  }
}
console.log('Mascot AI: 26 trạng thái đúng tư thế và ảnh hiển thị.')
