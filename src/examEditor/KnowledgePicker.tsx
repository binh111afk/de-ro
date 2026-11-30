import { useEffect, useMemo, useState } from 'react'
import { MathText } from '@/components/MathText'
import { SiteSelect } from '@/components/SiteSelect'
import { Button, inputClass } from '@/components/ui'
import { BOOK_SERIES, chapterTitleFor, deaccent, getKnowledgeChapters, KHUNG_SUBJECTS, type BookSeries, type KnowledgeChapter, type KnowledgeSelection } from '@/lib/khungPrompt'

const selectTrigger = 'flex h-9 w-full items-center justify-between gap-2 rounded-[6px] border border-line-2 bg-white px-2.5 text-[13px] font-semibold text-ink transition-all duration-200 hover:border-ink-4 focus:border-clay focus:outline-none focus:ring-2 focus:ring-clay/15'

export function KnowledgePicker({ value, onChange }: { value: KnowledgeSelection | null; onChange: (value: KnowledgeSelection | null) => void }) {
  const [subject, setSubject] = useState(value?.subject ?? 'Toán')
  const [grade, setGrade] = useState(value?.grade ?? 6)
  const [book, setBook] = useState<'' | BookSeries>(value?.book ?? '')
  const [picked, setPicked] = useState(value?.items ?? [])
  const [chapters, setChapters] = useState<KnowledgeChapter[]>([])
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('Đang tải…')
  const [retry, setRetry] = useState(0)
  const range = KHUNG_SUBJECTS.find(s => s.ten === subject)!.lops
  useEffect(() => {
    let active = true
    setChapters([])
    setStatus('Đang tải…')
    void getKnowledgeChapters(subject, grade).then(list => {
      if (!active) return
      setChapters(list)
      setStatus(list.length ? '' : 'Chưa có dữ liệu kiến thức cho môn và lớp này.')
    }).catch(() => { if (active) setStatus('Không tải được phạm vi kiến thức.') })
    return () => { active = false }
  }, [subject, grade, retry])
  const activeBook = book || undefined
  const shown = useMemo(() => {
    const needle = deaccent(query.trim())
    return chapters.map(c => {
      const hitChapter = !needle || deaccent(chapterTitleFor(c, activeBook)).includes(needle) || deaccent(c.title).includes(needle)
      return { ...c, items: hitChapter ? c.items : c.items.filter(i => deaccent(i.label).includes(needle)) }
    }).filter(c => c.items.length)
  }, [activeBook, chapters, query])
  const change = (items: string[], nextBook: '' | BookSeries = book) => {
    setPicked(items)
    onChange(items.length ? { subject, grade, ...(nextBook ? { book: nextBook } : {}), items } : null)
  }
  const toggle = (ids: string[], checked: boolean) => change(checked ? [...new Set([...picked, ...ids])] : picked.filter(id => !ids.includes(id)))
  return <div className="mt-4 space-y-3 text-ink">
    <div className="grid grid-cols-[minmax(0,1fr)_116px] gap-3">
      <div className="min-w-0 space-y-1"><span className="text-xs text-ink-3">Môn</span><SiteSelect value={subject} options={KHUNG_SUBJECTS.map(s => ({ value: s.ten, label: s.ten }))} label="Môn" searchable triggerClassName={selectTrigger} onChange={next => {
        const bounds = KHUNG_SUBJECTS.find(s => s.ten === next)!.lops
        setSubject(next); setGrade(Math.max(bounds[0], Math.min(bounds[1], grade))); change([]); setQuery('')
      }} /></div>
      <div className="space-y-1"><span className="text-xs text-ink-3">Lớp</span><SiteSelect value={String(grade)} options={Array.from({ length: range[1] - range[0] + 1 }, (_, i) => ({ value: String(range[0] + i), label: `Lớp ${range[0] + i}` }))} label="Lớp" triggerClassName={selectTrigger} onChange={next => { setGrade(Number(next)); change([]); setQuery('') }} /></div>
    </div>
    <div className="space-y-1"><span className="text-xs text-ink-3">Bộ sách</span><SiteSelect value={book} options={BOOK_SERIES} label="Bộ sách" triggerClassName={selectTrigger} onChange={next => { setBook(next); change(picked, next) }} /></div>
    <input className={`${inputClass} h-9 text-sm`} placeholder="Tìm kiến thức…" aria-label="Tìm kiến thức" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="flex items-center justify-between text-xs text-ink-3"><span>Đã chọn {picked.length} kiến thức</span><button type="button" className="cursor-pointer hover:text-ink disabled:opacity-40" disabled={!picked.length} onClick={() => change([])}>Bỏ chọn tất cả</button></div>
    <div className="max-h-[42dvh] min-h-32 overflow-y-auto overscroll-contain" aria-busy={status === 'Đang tải…'}>
      {status ? <div role="status" className="py-6 text-center text-sm text-ink-3">{status}{status.startsWith('Không tải') ? <Button size="sm" variant="soft" onClick={() => setRetry(n => n + 1)}>Thử lại</Button> : null}</div> : !shown.length ? <p className="py-6 text-center text-sm text-ink-3">Không tìm thấy kiến thức.</p> : shown.map(c => {
        const ids = chapters.find(chapter => chapter.id === c.id)!.items.map(i => i.id)
        const count = ids.filter(id => picked.includes(id)).length
        const title = chapterTitleFor(c, activeBook)
        return <section key={c.id} className="border-b border-line py-2 last:border-0">
          <label className="flex cursor-pointer items-start gap-2 py-2 text-sm font-semibold"><input type="checkbox" className="mt-1 shrink-0 accent-clay" aria-label={`Chọn cả ${title}`} checked={count === ids.length} ref={el => { if (el) el.indeterminate = count > 0 && count < ids.length }} onChange={e => toggle(ids, e.target.checked)} /><span>{title}</span></label>
          {c.items.map(i => <label key={i.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-2 text-[13px] leading-relaxed hover:bg-sunken"><input type="checkbox" className="mt-1 shrink-0 accent-clay" checked={picked.includes(i.id)} onChange={e => toggle([i.id], e.target.checked)} /><MathText>{i.label}</MathText></label>)}
        </section>
      })}
    </div>
  </div>
}
