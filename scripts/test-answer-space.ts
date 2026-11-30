import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { Packer } from 'docx'
import { answerParagraph, normalizeInlineBlanks } from '../src/lib/answerSpace'
import { blocksToTipTap, tipTapToBlocks } from '../src/examEditor/convert'
import { buildDocx } from '../src/examEditor/docxBlocks'
import { emptyDoc } from '../src/data/docTypes'

assert.equal(normalizeInlineBlanks('Số cần điền ...... - 2'), 'Số cần điền $\\ldots$ - 2')
assert.equal(normalizeInlineBlanks('$x.....y$'), '$x\\ldots y$')
assert.equal(normalizeInlineBlanks('$……-27=48$'), '$\\ldots -27=48$')
assert.equal(normalizeInlineBlanks('$0.025+1.5$'), '$0.025+1.5$')
const dots = answerParagraph('.'.repeat(150))
assert.equal(dots.text, '')
assert.equal(dots.format?.answerLine, true)
const title = answerParagraph('Bài giải')
assert.equal(title.format?.align, 'center')
assert.deepEqual(title.text, [{ text: 'Bài giải', marks: [{ type: 'bold' }] }])
const blocks = [{ type: 'paragraph' as const, text: 'Bài giải' }, { type: 'paragraph' as const, text: '.'.repeat(150) }]
const converted = blocksToTipTap(blocks)
assert.equal(converted.content?.[1].attrs?.answerLine, true)
const restored = tipTapToBlocks(converted)
assert.equal(restored[1].format?.answerLine, true)
const essay = blocksToTipTap([{ type: 'essay', no: 3, score: 1, text: 'Bài toán bao gạo', sub: ['Bài giải', '.'.repeat(150)] }])
assert.equal(essay.content?.[0].content?.[1].attrs?.align, 'center')
assert.equal(essay.content?.[0].content?.[2].attrs?.answerLine, true)
const loadedEssay = blocksToTipTap(tipTapToBlocks(essay))
assert.equal(loadedEssay.content?.[0].content?.[2].attrs?.answerLine, true)
const word = await buildDocx({ ...emptyDoc(), blocks })
const zip = await JSZip.loadAsync(await Packer.toBuffer(word))
const xml = await zip.file('word/document.xml')!.async('string')
assert.ok(xml.includes('w:val="dotted"'))
assert.ok(xml.includes('w:val="center"'))
assert.ok(!xml.includes('.'.repeat(50)))
console.log('Dòng trả lời: chấm đều, không tràn chữ; Bài giải đậm/căn giữa; Word giữ định dạng.')
