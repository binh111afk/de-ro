import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createCanvas, Path2D } from '@napi-rs/canvas'
import { render, type LaserTrail } from '../src/board/render'
import type { Paper, Pt } from '../src/board/scene'

// Canvas thật để kiểm nét, độ mờ và kích thước khi zoom; không gọi AI hay DB.
Object.assign(globalThis, {
  window: { devicePixelRatio: 1 }, Path2D,
  document: { createElement: () => createCanvas(512, 512) },
})
const originalNow = performance.now.bind(performance)
let now = 1000
Object.defineProperty(performance, 'now', { configurable: true, value: () => now })
const pts: Pt[] = Array.from({ length: 81 }, (_, i) => [35 + i * 3.5, 100 + Math.sin(i / 10) * 34])
const trail: LaserTrail = { pts, ts: pts.map((_, i) => 220 + i * 9), color: '#ff3b30', size: 1 }
function draw(age: number, paper: Paper = 'plain', zoom = 1, laser = [trail]) {
  now = 940 + age
  const canvas = createCanvas(360, 210)
  render(canvas as unknown as HTMLCanvasElement, [], { scrollX: 0, scrollY: 0, zoom }, {
    selected: [], marquee: null, hiddenId: null, paper, lasso: null, laser, eraser: null,
  })
  return canvas
}
function changedPixels(canvas: ReturnType<typeof createCanvas>, base: ReturnType<typeof createCanvas>) {
  const a = canvas.getContext('2d').getImageData(0, 0, 360, 210).data
  const b = base.getContext('2d').getImageData(0, 0, 360, 210).data
  let n = 0
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) n++
  return n
}
try {
  const sheet = createCanvas(1080, 420)
  const ctx = sheet.getContext('2d')
  for (const [row, paper] of (['plain', 'chalkboard'] as const).entries()) {
    const blank = draw(0, paper, 1, [])
    let previous = Infinity
    for (const [col, age] of [0, 250, 700].entries()) {
      const canvas = draw(age, paper)
      const visible = changedPixels(canvas, blank)
      assert.ok(visible > 0 && visible < previous, `${paper}: vệt phải thu nhỏ, mờ dần ở ${age} ms`)
      previous = visible
      ctx.drawImage(canvas, col * 360, row * 210)
    }
    assert.equal(changedPixels(draw(1000, paper), blank), 0, 'Hết thời gian thì không còn dấu vết')
  }
  const dot: LaserTrail = { pts: [[100, 100]], ts: [940], color: '#0a84ff' }
  const blank = draw(0, 'plain', 1, [])
  assert.ok(changedPixels(draw(250, 'plain', 1, [dot]), blank) > 0, 'Chấm chỉ vẫn tan mềm sau 120 ms')
  assert.equal(changedPixels(draw(1000, 'plain', 1, [dot]), blank), 0)
  const a = changedPixels(draw(0, 'plain', 1, [dot]), blank)
  const b = changedPixels(draw(0, 'plain', 2, [dot]), blank)
  assert.ok(Math.abs(a - b) < a * 0.1, 'Zoom không làm chấm laser phình to')
  mkdirSync('node_modules/.tmp', { recursive: true })
  writeFileSync('node_modules/.tmp/board-laser-preview.png', sheet.toBuffer('image/png'))
  console.log('Laser: render nền sáng/tối, mờ dần, chấm chỉ, hết vệt và zoom đều qua.')
} finally {
  Object.defineProperty(performance, 'now', { configurable: true, value: originalNow })
}
