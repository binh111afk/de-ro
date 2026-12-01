import assert from 'node:assert/strict'
import katex from 'katex'
import JSZip from 'jszip'
import { Document, Math as OMath, Packer, Paragraph } from 'docx'
import { latexToMath } from '../src/lib/latexMath'
import { blocksToTipTap, plainText, tipTapToBlocks } from '../src/examEditor/convert'
import { EXAM_COMPACT_MATH_EXAMPLE, examSystemPrompt } from '../src/lib/prompts/exam'

const grid = JSON.parse(JSON.stringify(EXAM_COMPACT_MATH_EXAMPLE))
const prompt = examSystemPrompt(undefined, 'Soạn bài đặt tính Toán lớp 2')
assert.ok(prompt.includes(JSON.stringify(grid)))
assert.ok(prompt.includes('Không lặp các ý đã đưa vào grid'))
const doc = blocksToTipTap([grid])
assert.equal(doc.content?.[0].type, 'examGrid')
assert.equal(doc.content?.[0].attrs?.cols, 3)
for (const cell of doc.content?.[0].content ?? []) {
  const math = cell.content?.filter(n => n.type === 'inlineMath') ?? []
  assert.equal(math.length, 1)
  const latex = String(math[0].attrs?.latex)
  assert.ok(latex.includes('\\begin{array}{r}'))
  assert.ok(latex.includes('\\hline'))
  assert.doesNotThrow(() => katex.renderToString(latex, { throwOnError: true }))
}
const restored = tipTapToBlocks(doc)[0]
assert.equal(restored.type, 'grid')
if (restored.type === 'grid') assert.deepEqual(restored.cells.map(plainText), grid.cells)
const formulas = grid.cells.map((cell: string) => cell.match(/\$([^$]+)\$/)![1])
const word = new Document({ sections: [{ children: formulas.map((latex: string) =>
  new Paragraph({ children: [new OMath({ children: latexToMath(latex) })] }),
) }] })
const zip = await JSZip.loadAsync(await Packer.toBuffer(word))
const xml = await zip.file('word/document.xml')!.async('string')
assert.equal((xml.match(/<m:mr>/g) ?? []).length, 12, 'Word giữ 4 hàng (2 ngoài + 2 trong) mỗi phép tính')
assert.equal((xml.match(/<m:mcJc m:val="right"/g) ?? []).length, 6)
assert.equal((xml.match(/<m:pos m:val="bot"/g) ?? []).length, 3, 'gạch nằm dưới cụm hai số')
assert.doesNotMatch(xml, /hline|begin\{|end\{/)
console.log('Đặt tính: 3 cột, công thức LaTeX hợp lệ và lưu/đọc giữ nguyên.')
