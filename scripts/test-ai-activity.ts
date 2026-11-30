import assert from 'node:assert/strict'
import { createLiveLog } from '../src/examEditor/ai/flowKit'
import { closeLog, type ActStep } from '../src/examEditor/ai/turns'

for (const [request, reply] of [
  ['xóa cả đề đi', '{"action":"replace","blocks":[]}'],
  ['xóa câu 2', '{"action":"patch","patch":[{"op":"remove","id":"k1"}]}'],
  ['đổi đáp án câu 1', '{"action":"patch","patch":[]}'],
  ['soạn đề mới', '{"action":"replace","blocks":[{"type":"question"}]}'],
]) {
  let log: ActStep[] = []
  const live = createLiveLog({
    mode: 'exam', text: request,
    logSet: f => { log = f(log) },
    logStart: label => { log = [...closeLog(log, 'done'), { label, state: 'active' }] },
    logPatch: patch => { log = log.map(s => s.state === 'active' ? { ...s, ...patch } : s) },
  })
  live.onProgress({ phase: 'think', thought: 0, thinking: '', text: '' })
  live.onProgress({ phase: 'write', thought: 0, thinking: '', text: '{' })
  live.onProgress({ phase: 'write', thought: 0, thinking: '', text: reply })
  assert.deepEqual(log.map(s => s.label), ['Suy nghĩ', 'Chuẩn bị thay đổi'], request)
}
console.log('Nhật ký AI: 4 yêu cầu không bị gán nhầm là viết đề.')

for (const [mode, reply, expected] of [
  ['exam', 'Bạn có thể dùng Ctrl+Z để hoàn tác.', 'Trả lời'],
  ['board', '{"ops":[{"op":"clear"}]}', 'Chuẩn bị thay đổi'],
  ['slide', '{"slides":[]}', 'Lập dàn ý'],
] as const) {
  const labels: string[] = []
  createLiveLog({ mode, text: '', logSet: () => {}, logPatch: () => {}, logStart: label => { labels.push(label) } })
    .onProgress({ phase: 'write', thought: 0, thinking: '', text: reply })
  assert.deepEqual(labels, [expected])
}
console.log('Nhật ký AI: trả lời, bảng vẽ và dàn ý đúng trạng thái.')
