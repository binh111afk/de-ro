import assert from 'node:assert/strict'
import { getKnowledgeChapters, selectedKnowledgePrompt, KHUNG_SUBJECTS } from '../src/lib/khungPrompt'

const chapters = await getKnowledgeChapters('Toán', 6)
assert.ok(chapters.length > 1)
assert.ok(chapters[0].items.length > 1)
const selected = chapters[0].items[0]
const prompt = await selectedKnowledgePrompt({ subject: 'Toán', grade: 6, items: [selected.id] })
assert.ok(prompt.includes(selected.label))
assert.ok(!prompt.includes(`- ${chapters[0].items[1].label}`), 'không mở rộng ra kiến thức chưa tick')
assert.ok(prompt.includes('chỉ kiểm tra các kiến thức đã tick'))
assert.ok(chapters[0].bookTitles?.KNTT, 'có tên chương theo bộ sách KNTT')
const knttPrompt = await selectedKnowledgePrompt({ subject: 'Toán', grade: 6, book: 'KNTT', items: [selected.id] })
assert.ok(knttPrompt.includes('Kết nối tri thức'))
assert.ok(knttPrompt.includes(chapters[0].bookTitles!.KNTT!))
await assert.rejects(() => selectedKnowledgePrompt({ subject: 'Toán', grade: 6, items: ['không tồn tại'] }))
assert.deepEqual(await getKnowledgeChapters('Toán', 13), [])
for (const subject of KHUNG_SUBJECTS) {
  const list = await getKnowledgeChapters(subject.ten, subject.lops[0])
  const ids = list.flatMap(c => c.items.map(i => i.id))
  assert.equal(ids.length, new Set(ids).size, subject.ten)
}
console.log('Phạm vi kiến thức: chọn mục con, giới hạn môn/lớp, ID các môn đều đúng.')
