import type { FormatAttrs, RichText } from '@/data/docTypes'

/** Dòng trả lời co theo bề rộng trang, không dùng một chuỗi dấu chấm có độ dài cố định. */
export function answerParagraph(text: RichText, format?: FormatAttrs): { text: RichText; format?: FormatAttrs } {
  if (typeof text !== 'string' && text.some(s => s.image || s.marks?.some(m => m.type === 'textStyle' && /mono|Consolas/i.test(String(m.attrs?.fontFamily ?? ''))))) return { text, format }
  const plain = typeof text === 'string' ? text : text.map(s => s.text).join('')
  if (/^[ \t]*[.…· \t]{8,}[ \t]*$/.test(plain) && /[.…·]/.test(plain)) {
    return { text: '', format: { ...format, answerLine: true, indentFirstLine: 0, spaceBefore: 8, spaceAfter: 6 } }
  }
  if (/^\s*(?:\*\*)?Bài giải\s*[:：]?(?:\*\*)?\s*$/iu.test(plain)) {
    return { text: [{ text: 'Bài giải', marks: [{ type: 'bold' }] }], format: { ...format, align: 'center', indentLeft: 0, indentFirstLine: 0 } }
  }
  return { text, format }
}

/** Chỗ trống inline dùng cùng dấu chấm toán, kể cả khi AI gõ dấu chấm thô trong công thức. */
export function normalizeInlineBlanks(text: string): string {
  return text.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\.{5,}|…{2,}/g, part => part.startsWith('$')
    ? part.replace(/(?:\.[ \t]*){3,}|…+|⋯/g, '\\ldots ')
    : '$\\ldots$')
}
