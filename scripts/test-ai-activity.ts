import assert from 'node:assert/strict'
import { createLiveLog } from '../src/examEditor/ai/flowKit'
import { closeLog, type ActStep, type AiMode } from '../src/examEditor/ai/turns'

function harness(mode: AiMode = 'exam', text = '') {
  let log: ActStep[] = []
  const live = createLiveLog({
    mode, text,
    logSet: f => { log = f(log) },
    logStart: label => { log = [...closeLog(log, 'done'), { label, state: 'active' }] },
    logPatch: patch => { log = log.map(s => s.state === 'active' ? { ...s, ...patch } : s) },
  })
  return {
    live,
    log: () => log,
    write: (text: string) => live.onProgress({ phase: 'write', thought: 0, thinking: '', text }),
  }
}

for (const [request, reply] of [
  ['xóa cả đề đi', '{"action":"replace","blocks":[]}'],
  ['xóa câu 2', '{"action":"patch","patch":[{"op":"remove","id":"k1"}]}'],
  ['đổi đáp án câu 1', '{"action":"patch","patch":[]}'],
  ['soạn đề mới', '{"action":"replace","blocks":[{"type":"question"}]}'],
]) {
  const h = harness('exam', request)
  h.live.onProgress({ phase: 'think', thought: 0, thinking: '', text: '' })
  h.write('{')
  assert.equal(h.log().at(-1)?.label, 'Trả lời')
  h.write(reply)
  assert.deepEqual(h.log().map(s => s.label), ['Suy nghĩ', 'Chuẩn bị thay đổi'], request)
}

for (const [mode, reply, expected] of [
  ['exam', 'Xin chào!', 'Trả lời'],
  ['exam', '{"say":"Xin chào!"}', 'Trả lời'],
  ['exam', '{"action":"chat","say":"Xin chào!"}', 'Trả lời'],
  ['exam', '{"action":"ask","intro":"Bạn muốn soạn môn nào?"}', 'Hỏi thêm thông tin'],
  ['exam', '```json', 'Trả lời'],
  ['exam', '```python\nprint("Xin chào")', 'Trả lời'],
  ['exam', '```json\n{"action":"patch","patch":[]}', 'Chuẩn bị thay đổi'],
  ['exam', String.raw`{"say":"Ví dụ \"action\":\"patch\""}`, 'Trả lời'],
  ['online', '{"message":"Xin chào!","questions":[]}', 'Trả lời'],
  ['board', '{"say":"Xin chào!","ops":[]}', 'Trả lời'],
  ['board', '{"ops":[{"op":"clear"}]}', 'Chuẩn bị thay đổi'],
  ['slide', '{"say":"Xin chào!"}', 'Trả lời'],
  ['slide', '{"slides":[]}', 'Lập dàn ý'],
] as const) {
  const h = harness(mode)
  // Token JSON có thể đến rất sát nhau: nhãn vẫn phải cập nhật trước throttle.
  for (let i = 1; i <= reply.length; i++) h.write(reply.slice(0, i))
  assert.equal(h.log().at(-1)?.label, expected, reply)
  assert.equal(h.log().length, 1, 'Đổi nhãn trong cùng một bước')
}

const chat = harness('exam', 'chỉ trả lời trong chat')
chat.write('{"action":"patch","patch":[]}')
assert.equal(chat.log().at(-1)?.label, 'Trả lời')

const retry = harness()
retry.write('{"action":"patch","patch":[]}')
retry.live.onProgress({ phase: 'retry', thought: 0, thinking: '', text: '' })
retry.write('Xin chào!')
assert.equal(retry.log().at(-1)?.label, 'Trả lời')
assert.equal(retry.log().filter(s => s.state === 'active').length, 1)
assert.ok(!retry.log().some(s => s.label === 'Chuẩn bị thay đổi'))

const originalNow = Date.now
try {
  let now = originalNow()
  Date.now = () => now
  const h = harness('exam', 'đổi câu 1 thành tự luận')
  h.write('{')
  now += 250
  h.write('{"action":"patch","patch":[{"blocks":[{"type":"essay","text":"Bài mới"},{"type":"question","text":"Câu mới"}]}]}')
  assert.equal(h.log().at(-1)?.note, '2 câu', 'Không lấy số câu được nhắc tới làm tổng tiến độ')
} finally {
  Date.now = originalNow
}
console.log('Nhật ký AI: lời chào, hỏi thêm, markdown, sửa đề, stream từng ký tự và thử lại đều qua.')
