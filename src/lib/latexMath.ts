/**
 * LaTeX (phần hay gặp trong đề Toán/Lý/Hoá) → equation Word (OMML) qua các lớp Math của thư viện `docx`.
 * Hai bước: đọc LaTeX thành cây nhỏ, rồi dựng thành phần `docx`.
 *
 * ponytail: chỉ phủ phân số, căn, mũ/chỉ số, ngoặc \left\right, tổng/tích phân/giới hạn, chữ Hy Lạp, ký hiệu hay dùng.
 * Lệnh lạ in tên lệnh.
 */
import {
  BuilderElement,
  MathAngledBrackets,
  MathCurlyBrackets,
  MathFraction,
  MathIntegral,
  MathLimitLower,
  MathPreSubSuperScript,
  MathRadical,
  MathRoundBrackets,
  MathRun,
  MathSquareBrackets,
  MathSubScript,
  MathSubSuperScript,
  MathSum,
  MathSuperScript,
} from 'docx'

type XmlComponent = InstanceType<typeof BuilderElement>
type MathComponent = ConstructorParameters<typeof MathFraction>[0]['numerator'][number]

type Node =
  | { t: 'text'; s: string; style?: 'plain' | 'normal' | 'bold' | 'italic' }
  | { t: 'frac'; n: Node[]; d: Node[] }
  | { t: 'sqrt'; deg?: Node[]; body: Node[] }
  | { t: 'script'; base: Node[]; sub?: Node[]; sup?: Node[]; pre?: boolean }
  | { t: 'cases'; rows: Node[][] }
  | { t: 'array'; rows: Node[][]; align: string; lines: number[] }
  | { t: 'brackets'; open: string; close: string; body: Node[] }
  | { t: 'nary'; kind: 'sum' | 'int'; sub?: Node[]; sup?: Node[]; body: Node[] }
  | { t: 'lim'; name: string; sub: Node[]; body: Node[] }
  | { t: 'acc'; chr: string; body: Node[] }

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι',
  kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
  mid: '|', vert: '|',
  infty: '∞', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', leftrightarrow: '↔', mapsto: '↦',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨', perp: '⊥', parallel: '∥', angle: '∠', triangle: '△', circ: '∘', degree: '°',
  partial: '∂', nabla: '∇', prime: '′', ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', because: '∵', therefore: '∴', setminus: '∖', star: '⋆', bullet: '•',
  langle: '⟨', rangle: '⟩', lbrace: '{', rbrace: '}', '{': '{', '}': '}', '%': '%', $: '$', _: '_', '&': '&', '#': '#',
  ',': ' ', ';': ' ', ':': ' ', ' ': ' ', quad: '  ', qquad: '    ', '!': '', '\\': ' ',
}

const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'max', 'min', 'det', 'gcd', 'deg', 'dim', 'ker', 'sup', 'inf'])
/** dấu trên đầu: ký tự gộp (m:acc); `overline`/`bar` dùng gạch ngang (m:bar) nên để chr rỗng */
const ACCENTS: Record<string, string> = { vec: '⃗', overrightarrow: '⃗', overline: '', bar: '', hat: '̂', widehat: '̂', tilde: '̃', dot: '̇', ddot: '̈' }
const BLACKBOARD: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ' }
const ARRAYS = new Set(['cases', 'aligned', 'align', 'array', 'matrix', 'pmatrix', 'bmatrix', 'gathered', 'split'])

type Tok = { k: 'cmd' | 'ch' | 'open' | 'close' | 'sup' | 'sub' | 'amp' | 'space'; v: string }

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '\\') {
      const m = /^[a-zA-Z]+/.exec(src.slice(i + 1))
      if (m) {
        out.push({ k: 'cmd', v: m[0] })
        i += m[0].length
      } else {
        out.push({ k: 'cmd', v: src[i + 1] ?? '' })
        i += 1
      }
    } else if (c === '{') out.push({ k: 'open', v: c })
    else if (c === '}') out.push({ k: 'close', v: c })
    else if (c === '^') out.push({ k: 'sup', v: c })
    else if (c === '_') out.push({ k: 'sub', v: c })
    else if (c === '&') out.push({ k: 'amp', v: c })
    else out.push({ k: /\s/.test(c) ? 'space' : 'ch', v: c })
  }
  return out
}

class Parser {
  private i = 0
  constructor(private readonly toks: Tok[]) {}

  private peek() {
    while (this.toks[this.i]?.k === 'space') this.i++
    return this.toks[this.i]
  }

  /** Đọc dãy phần tử tới khi gặp `}` (không nuốt) hoặc hết, hoặc tới lệnh `stop` (không nuốt). */
  seq(stop?: (t: Tok) => boolean): Node[] {
    const out: Node[] = []
    for (;;) {
      const t = this.peek()
      if (!t || t.k === 'close' || (stop && stop(t))) return out
      out.push(...this.term())
    }
  }

  /** Một phần tử kèm chỉ số trên/dưới theo sau. */
  private term(): Node[] {
    const leading = this.peek()
    const pre = leading?.k === 'sup' || leading?.k === 'sub'
    const base = pre ? [] : this.atom()
    let sub: Node[] | undefined
    let sup: Node[] | undefined
    for (;;) {
      const t = this.peek()
      if (t?.k === 'sup' && !sup) {
        this.i++
        sup = this.arg()
      } else if (t?.k === 'sub' && !sub) {
        this.i++
        sub = this.arg()
      } else break
    }
    if (!sub && !sup) return base
    if (!base.length) {
      const next = this.peek()
      const children = next && (next.k === 'ch' || next.k === 'open' || (next.k === 'cmd' && next.v !== 'end' && next.v !== 'right'))
        ? this.term()
        : []
      return [{ t: 'script', base: children, sub, sup, pre: true }]
    }
    const last = base[base.length - 1]
    // tổng/tích phân/giới hạn nhận chỉ số làm cận
    if (last && (last.t === 'nary' || last.t === 'lim')) {
      Object.assign(last, last.t === 'nary' ? { sub, sup } : { sub: sub ?? [] })
      return base
    }
    return [{ t: 'script', base, sub, sup }]
  }

  /** Đối số của lệnh/chỉ số: `{…}` hoặc một ký tự/lệnh. */
  private arg(): Node[] {
    const t = this.peek()
    if (!t) return []
    if (t.k === 'open') {
      this.i++
      const inner = this.seq()
      if (this.peek()?.k === 'close') this.i++
      return inner
    }
    return this.atom()
  }

  private atom(): Node[] {
    const t = this.toks[this.i++]
    if (!t) return []
    if (t.k === 'open') {
      this.i--
      return this.arg()
    }
    if (t.k === 'ch') return [{ t: 'text', s: t.v }]
    if (t.k === 'amp') return [{ t: 'text', s: ' ', style: 'normal' }]
    if (t.k === 'sup' || t.k === 'sub') return []
    return this.command(t.v)
  }

  private command(name: string): Node[] {
    switch (name) {
      case 'frac':
      case 'dfrac':
      case 'tfrac': {
        const n = this.arg()
        return [{ t: 'frac', n, d: this.arg() }]
      }
      case 'sqrt': {
        let deg: Node[] | undefined
        if (this.peek()?.k === 'ch' && this.peek()!.v === '[') {
          this.i++
          deg = this.seq((t) => t.k === 'ch' && t.v === ']')
          this.i++
        }
        return [{ t: 'sqrt', deg, body: this.arg() }]
      }
      case 'left': {
        const open = this.delim()
        const body = this.seq((t) => t.k === 'cmd' && t.v === 'right')
        if (this.peek()) this.i++
        return [{ t: 'brackets', open, close: this.delim(), body }]
      }
      case 'right':
      // lệnh cỡ chữ/khoảng trắng không có nghĩa trong công thức Word — bỏ qua
      case 'displaystyle':
      case 'textstyle':
      case 'scriptstyle':
      case 'limits':
      case 'nolimits':
        return []
      case 'sum':
      case 'prod':
        return [{ t: 'nary', kind: 'sum', body: [] }]
      case 'int':
      case 'iint':
      case 'oint':
        return [{ t: 'nary', kind: 'int', body: [] }]
      case 'lim':
        return [{ t: 'lim', name: 'lim', sub: [], body: [] }]
      case 'text':
      case 'textrm':
        return [{ t: 'text', s: this.literalText(), style: 'normal' }]
      case 'textbf':
      case 'textit':
        return [{ t: 'text', s: this.literalText(), style: name === 'textbf' ? 'bold' : 'italic' }]
      case 'mathrm':
      case 'mathbf':
      case 'mathit':
      case 'operatorname':
      case 'mathcal':
      case 'mathsf': {
        const style = name === 'mathbf' ? 'bold' : name === 'mathit' ? 'italic' : name === 'mathrm' ? 'normal' : 'plain'
        return this.arg().map((n) => styled(n, style))
      }
      case 'mathbb': {
        const s = flatText(this.arg())
        return [{ t: 'text', s: s.split('').map((c) => BLACKBOARD[c] ?? c).join('') }]
      }
      case 'begin': {
        const env = flatText(this.arg())
        if (!ARRAYS.has(env)) return []
        const alignment = env === 'array' ? flatText(this.arg()).trim() : ''
        const singleColumn = /^[rlc]$/.test(alignment)
        const rows: Node[][] = [[]]
        const lines: number[] = []
        let hasAmp = false
        for (;;) {
          const t = this.peek()
          if (!t || t.k === 'close' || (t.k === 'cmd' && t.v === 'end')) break
          if (t.k === 'amp') hasAmp = true
          if (t.k === 'cmd' && t.v === '\\') {
            this.i++
            rows.push([])
          } else if (singleColumn && t.k === 'cmd' && t.v === 'hline') {
            this.i++
            const above = rows.length - (rows[rows.length - 1].length ? 1 : 2)
            if (above >= 0) lines.push(above)
          } else rows[rows.length - 1].push(...this.term())
        }
        if (this.peek()?.v === 'end') {
          this.i++
          this.arg()
        }
        if (singleColumn || (env === 'aligned' && !hasAmp)) {
          const align = singleColumn ? (alignment === 'r' ? 'right' : alignment === 'l' ? 'left' : 'center') : 'right'
          return [{ t: 'array', rows: rows.filter(row => row.length), align, lines }]
        }
        return env === 'cases'
          ? [{ t: 'cases', rows: rows.filter((row) => row.length) }]
          : rows.flatMap((row, i) => i ? [{ t: 'text', s: '; ', style: 'normal' }, ...row] : row)
      }
      case 'end':
        this.arg()
        return []
    }
    if (name in ACCENTS) return [{ t: 'acc', chr: ACCENTS[name], body: this.arg() }]
    if (FUNCTIONS.has(name)) return [{ t: 'text', s: name + ' ' }]
    if (name in SYMBOLS) {
      const s = SYMBOLS[name]
      return [{ t: 'text', s, ...(s && !s.trim() ? { style: 'normal' } : {}) }]
    }
    return [{ t: 'text', s: name }]
  }

  private literalText(): string {
    if (this.peek()?.k !== 'open') return flatText(this.arg())
    this.i++
    let depth = 1
    let out = ''
    while (depth && this.i < this.toks.length) {
      const t = this.toks[this.i++]
      if (t.k === 'open') depth++
      else if (t.k === 'close') depth--
      else if (t.k === 'cmd') out += SYMBOLS[t.v] ?? t.v
      else out += t.v
    }
    return out
  }

  private delim(): string {
    this.peek()
    const t = this.toks[this.i++]
    if (!t) return '.'
    return t.k === 'cmd' ? '\\' + t.v : t.v
  }
}

const flatText = (nodes: Node[]): string =>
  nodes.map((n) => (n.t === 'text' ? n.s : n.t === 'script' ? flatText(n.base) : '')).join('')

function styled(n: Node, style: 'plain' | 'normal' | 'bold' | 'italic'): Node {
  if (n.t === 'text') return { ...n, style: n.style ?? style }
  if (n.t === 'script') return { ...n, base: n.base.map((child) => styled(child, style)) }
  return n
}

/* ---- dựng thành phần docx ---- */

function mathElement(name: string, children: unknown[] = [], value?: string): XmlComponent {
  return new BuilderElement({
    name: `m:${name}`,
    children: children as XmlComponent[],
    ...(value !== undefined ? { attributes: { val: { key: 'm:val', value } } } : {}),
  })
}

function emit(nodes: Node[]): MathComponent[] {
  const out: MathComponent[] = []
  let text = ''
  let style: Extract<Node, { t: 'text' }>['style']
  const flush = () => {
    if (text) out.push(new MathRun(style === 'normal' ? { text, normalText: true } : { text, style }))
    text = ''
  }
  for (const n of nodes) {
    if (n.t === 'text') {
      if (n.style !== style) flush()
      style = n.style
      text += n.s
      continue
    }
    flush()
    const sub = (x: Node[] | undefined) => (x ? emit(x) : undefined)
    switch (n.t) {
      case 'frac':
        out.push(new MathFraction({ numerator: emit(n.n), denominator: emit(n.d) }))
        break
      case 'sqrt':
        out.push(new MathRadical({ children: emit(n.body), degree: sub(n.deg) }))
        break
      case 'script': {
        const base = emit(n.base)
        if (n.pre) out.push(new MathPreSubSuperScript({
          children: base,
          subScript: n.sub?.length ? emit(n.sub) : [new MathRun('\u200b')],
          superScript: n.sup?.length ? emit(n.sup) : [new MathRun('\u200b')],
        }))
        else if (n.sub && n.sup) out.push(new MathSubSuperScript({ children: base, subScript: emit(n.sub), superScript: emit(n.sup) }))
        else if (n.sup) out.push(new MathSuperScript({ children: base, superScript: emit(n.sup) }))
        else out.push(new MathSubScript({ children: base, subScript: emit(n.sub ?? []) }))
        break
      }
      case 'array':
        out.push(mathElement('m', [
          mathElement('mPr', [mathElement('mcs', [mathElement('mc', [mathElement('mcPr', [
            mathElement('count', [], '1'), mathElement('mcJc', [], n.align),
          ])])])]),
          ...n.rows.map((row, i) => {
            const body = emit(row)
            const content = n.lines.includes(i)
              ? [mathElement('bar', [mathElement('barPr', [mathElement('pos', [], 'bot')]), mathElement('e', body)])]
              : body
            return mathElement('mr', [mathElement('e', content)])
          }),
        ]) as unknown as MathComponent)
        break
      case 'cases':
        if (n.rows.length) out.push(mathElement('d', [
          mathElement('dPr', [mathElement('begChr', [], '{'), mathElement('endChr', [], '')]),
          mathElement('e', [mathElement('eqArr', n.rows.map((row) => mathElement('e', emit(row))))]),
        ]) as unknown as MathComponent)
        break
      case 'brackets': {
        const body = emit(n.body)
        if (n.open === '(' ) out.push(new MathRoundBrackets({ children: body }))
        else if (n.open === '[') out.push(new MathSquareBrackets({ children: body }))
        else if (n.open === '\\{' && n.close === '.') out.push(mathElement('d', [
          mathElement('dPr', [mathElement('begChr', [], '{'), mathElement('endChr', [], '')]),
          mathElement('e', body),
        ]) as unknown as MathComponent)
        else if (n.open === '\\{') out.push(new MathCurlyBrackets({ children: body }))
        else if (n.open === '\\langle') out.push(new MathAngledBrackets({ children: body }))
        else out.push(new MathRun(n.open === '.' ? '' : n.open.replace(/^\\/, '')), ...body, new MathRun(n.close === '.' ? '' : n.close.replace(/^\\/, '')))
        break
      }
      case 'nary':
        // số hạng ngay sau tổng/tích phân đã nằm trong chuỗi tiếp theo; để trống thì Word hiện ô chờ, nên gom ở bước `group`
        out.push(n.kind === 'sum' ? new MathSum({ children: emit(n.body), subScript: sub(n.sub), superScript: sub(n.sup) }) : new MathIntegral({ children: emit(n.body), subScript: sub(n.sub), superScript: sub(n.sup) }))
        break
      case 'acc': {
        const body = new BuilderElement({ name: 'm:e', children: emit(n.body) as unknown as XmlComponent[] })
        out.push(
          (n.chr
            ? new BuilderElement({ name: 'm:acc', children: [new BuilderElement({ name: 'm:accPr', children: [new BuilderElement<{ val: string }>({ name: 'm:chr', attributes: { val: { key: 'm:val', value: n.chr } } })] }), body] })
            : new BuilderElement({ name: 'm:bar', children: [new BuilderElement({ name: 'm:barPr', children: [new BuilderElement<{ val: string }>({ name: 'm:pos', attributes: { val: { key: 'm:val', value: 'top' } } })] }), body] })) as unknown as MathComponent,
        )
        break
      }
      case 'lim':
        out.push(new MathLimitLower({ children: [new MathRun(n.name)], limit: emit(n.sub) }), ...emit(n.body))
        break
    }
  }
  flush()
  return out
}

/** Số hạng ngay sau ∑ / ∫ thành thân của nó (một phần tử, kể cả chỉ số của nó). */
function attachBodies(nodes: Node[]): Node[] {
  const out: Node[] = []
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (n.t === 'nary' && !n.body.length && i + 1 < nodes.length) {
      const next = nodes[i + 1]
      // lấy một số hạng: nếu là chữ nhiều ký tự chỉ lấy ký tự đầu
      if (next.t === 'text' && next.s.length > 1) {
        out.push({ ...n, body: [{ t: 'text', s: next.s[0] }] }, { t: 'text', s: next.s.slice(1) })
      } else out.push({ ...n, body: [next] })
      i++
    } else out.push(n)
  }
  return out.map((n) => {
    if (n.t === 'cases' || n.t === 'array') return { ...n, rows: n.rows.map(attachBodies) }
    if (n.t === 'frac') return { ...n, n: attachBodies(n.n), d: attachBodies(n.d) }
    if (n.t === 'brackets') return { ...n, body: attachBodies(n.body) }
    if (n.t === 'sqrt' || n.t === 'acc') return { ...n, body: attachBodies(n.body) }
    return n
  })
}

/** LaTeX → thành phần equation của Word. Lỗi bất ngờ thì trả chữ thô để không mất nội dung. */
export function latexToMath(src: string): MathComponent[] {
  try {
    const parser = new Parser(tokenize(src))
    return emit(attachBodies(parser.seq(() => false)))
  } catch {
    return [new MathRun(src)]
  }
}
