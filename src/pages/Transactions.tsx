import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { FileSpreadsheet, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import type { NewTransaction, PageProps, Transaction } from '../lib/types'
import { useLedger } from '../state/LedgerContext'
import { colorFor, dayLabel, monthLabel, todayYmd, won } from '../lib/format'
import { loadSample, parseLedgerFile, SAMPLE_MONTHS } from '../lib/importXlsx'
import Modal from '../components/transactions/Modal'
import TransactionForm from '../components/transactions/TransactionForm'
import ImportPreview from '../components/transactions/ImportPreview'

interface Preview { title: string; rows: NewTransaction[]; skipped: number }

export default function Transactions(_: PageProps) {
  const { transactions, monthTransactions, month, setMonth, categories, methods, loading, error, add, update, remove } = useLedger()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [sampleOpen, setSampleOpen] = useState(false)
  const [busyMsg, setBusyMsg] = useState('')
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const monthCats = useMemo(() => [...new Set(monthTransactions.map((t) => t.category))], [monthTransactions])
  const activeCat = cat && monthCats.includes(cat) ? cat : ''

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return monthTransactions.filter((t) =>
      (!activeCat || t.category === activeCat) && (!needle || t.item.toLowerCase().includes(needle)))
  }, [monthTransactions, q, activeCat])

  const groups = useMemo(() => {
    const sorted = [...filtered].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    const map = new Map<string, Transaction[]>()
    for (const t of sorted) map.set(t.date, [...(map.get(t.date) ?? []), t])
    return [...map.entries()]
  }, [filtered])

  const spend = filtered.filter((t) => t.type === '지출').reduce((s, t) => s + t.amount, 0)
  const income = filtered.filter((t) => t.type === '수입').reduce((s, t) => s + t.amount, 0)

  const defaultDate = () => {
    const today = todayYmd()
    return today.startsWith(month) ? today : `${month}-01`
  }
  const openAdd = () => { setEditing(null); setFormOpen(true) }
  const openEdit = (t: Transaction) => { setEditing(t); setFormOpen(true) }

  const submitForm = async (data: NewTransaction) => {
    if (editing) await update(editing.id, data)
    else await add([data])
    setFormOpen(false)
    setNotice(editing ? '내역을 고쳤어요.' : '내역을 추가했어요.')
    // 다른 달 날짜로 저장했다면 그 달로 이동해서 결과가 보이게 한다
    if (!data.date.startsWith(month)) setMonth(data.date.slice(0, 7))
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true); setDeleteError('')
    try { await remove([deleting.id]); setDeleting(null); setNotice('내역을 지웠어요.') }
    catch (e) { setDeleteError(e instanceof Error ? e.message : '지우지 못했어요.') }
    finally { setDeleteBusy(false) }
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setProblem(''); setNotice(''); setBusyMsg('엑셀 파일을 읽는 중…')
    try {
      const r = await parseLedgerFile(file)
      setPreview({ title: '엑셀 가져오기', ...r })
    } catch (err) {
      setProblem(err instanceof Error ? err.message : '파일을 읽지 못했어요.')
    } finally { setBusyMsg('') }
  }

  const pickSample = async (ym: string) => {
    setSampleOpen(false)
    setProblem(''); setNotice(''); setBusyMsg(`${monthLabel(ym)} 연습 자료를 불러오는 중…`)
    try {
      const r = await loadSample(ym)
      setPreview({ title: `${monthLabel(ym)} 연습 자료`, ...r })
    } catch (err) {
      setProblem(err instanceof Error ? err.message : '연습 자료를 불러오지 못했어요.')
    } finally { setBusyMsg('') }
  }

  const confirmImport = async (rows: NewTransaction[]) => {
    await add(rows)
    const latest = rows.map((r) => r.date.slice(0, 7)).sort().pop()
    if (latest) setMonth(latest)
    setPreview(null)
    setNotice(`${rows.length}건을 가져왔어요.`)
  }

  const actions = (
    <>
      <button type="button" className="btn-gold" onClick={openAdd}><Plus size={16} />내역 추가</button>
      <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}><FileSpreadsheet size={16} />엑셀 가져오기</button>
      <button type="button" className="btn-ghost" onClick={() => setSampleOpen(true)}><Sparkles size={16} />연습 자료 불러오기</button>
    </>
  )

  return (
    <section className="space-y-4" aria-label="내역">
      <div className="flex flex-wrap gap-2">{actions}</div>
      <input ref={fileRef} type="file" accept=".xlsx" className="hidden" aria-label="엑셀 파일 고르기" onChange={onFile} />

      {busyMsg && <p role="status" className="text-sm text-gold-soft">{busyMsg}</p>}
      {notice && <p role="status" className="rounded-xl bg-pine/40 px-3 py-2 text-sm text-gold-soft">🎁 {notice}</p>}
      {problem && <p role="alert" className="rounded-xl bg-berry/30 px-3 py-2 text-sm text-cream">{problem}</p>}
      {error && <p role="alert" className="rounded-xl bg-berry/30 px-3 py-2 text-sm text-cream">자료를 불러오지 못했어요: {error}</p>}

      {loading && transactions.length === 0 ? (
        <div className="card text-center text-sm text-ink-soft">내역을 불러오는 중이에요…</div>
      ) : monthTransactions.length === 0 ? (
        <div className="card py-10 text-center">
          <div className="text-4xl" aria-hidden>🎄</div>
          <h2 className="title mt-2 text-xl">{monthLabel(month)}에는 아직 내역이 없어요</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">
            직접 한 건씩 적어도 되고, 엑셀 파일이나 연습 자료로 한꺼번에 채울 수도 있어요.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-berry" onClick={openAdd}><Plus size={16} />내역 추가</button>
            <button type="button" className="btn-plain" onClick={() => fileRef.current?.click()}><FileSpreadsheet size={16} />엑셀 가져오기</button>
            <button type="button" className="btn-plain" onClick={() => setSampleOpen(true)}><Sparkles size={16} />연습 자료 불러오기</button>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input className="input pl-9" type="search" placeholder="항목으로 찾기 (예: 마트)" aria-label="항목 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="카테고리 고르기">
            {['', ...monthCats].map((c) => {
              const on = activeCat === c
              return (
                <button key={c || 'all'} type="button" aria-pressed={on} onClick={() => setCat(c)}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${on ? 'border-pine bg-pine text-white' : 'border-ink/15 text-ink-soft hover:bg-ink/5'}`}>
                  {c || '전체'}
                </button>
              )
            })}
          </div>

          {groups.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-soft">찾는 내역이 없어요. 검색어나 카테고리를 바꿔 보세요.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {groups.map(([date, items]) => {
                const daySpend = items.filter((t) => t.type === '지출').reduce((s, t) => s + t.amount, 0)
                return (
                  <div key={date}>
                    <div className="flex items-baseline justify-between gap-2 border-b border-gold/60 pb-1">
                      <h3 className="title text-sm">{dayLabel(date)}</h3>
                      <span className="text-xs text-ink-soft">지출 {won(daySpend)}</span>
                    </div>
                    <ul className="divide-y divide-ink/10">
                      {items.map((t) => (
                        <li key={t.id} className="flex items-center gap-2 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-ink" title={t.item}>{t.item}</p>
                            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-ink-soft">
                              <span className="shrink-0 rounded-full px-2 py-0.5 text-white" style={{ background: colorFor(t.category, categories) }}>{t.category}</span>
                              <span className="truncate">{t.method}</span>
                            </p>
                          </div>
                          <span className={`shrink-0 text-sm font-semibold tabular-nums ${t.type === '수입' ? 'text-pine' : 'text-ink'}`}>
                            {t.type === '수입' ? '+' : ''}{won(t.amount)}
                          </span>
                          <div className="flex shrink-0">
                            <button type="button" aria-label={`${t.item} 고치기`} title="고치기" onClick={() => openEdit(t)} className="cursor-pointer rounded-full p-1.5 text-ink-soft hover:bg-ink/10 hover:text-ink"><Pencil size={15} /></button>
                            <button type="button" aria-label={`${t.item} 지우기`} title="지우기" onClick={() => { setDeleteError(''); setDeleting(t) }} className="cursor-pointer rounded-full p-1.5 text-ink-soft hover:bg-berry/10 hover:text-berry-deep"><Trash2 size={15} /></button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-cream-dim px-4 py-2.5 text-sm">
            <span>{filtered.length}건</span>
            <span className="text-right">
              지출 <b>{won(spend)}</b>
              {income > 0 && <> · 수입 <b className="text-pine">+{won(income)}</b></>}
            </span>
          </div>
        </div>
      )}

      {formOpen && (
        <TransactionForm
          editing={editing}
          defaultDate={defaultDate()}
          categories={categories}
          methods={methods}
          onSubmit={submitForm}
          onClose={() => setFormOpen(false)}
        />
      )}

      {deleting && (
        <Modal title="내역을 지울까요?" onClose={() => setDeleting(null)}>
          <p className="text-sm">
            <b>{dayLabel(deleting.date)} · {deleting.item}</b> ({won(deleting.amount)}) 내역을 지워요. 지운 뒤에는 되돌릴 수 없어요.
          </p>
          {deleteError && <p role="alert" className="mt-3 rounded-xl bg-berry/10 px-3 py-2 text-sm text-berry-deep">{deleteError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-plain" onClick={() => setDeleting(null)}>취소</button>
            <button type="button" className="btn-berry" disabled={deleteBusy} onClick={confirmDelete}>{deleteBusy ? '지우는 중…' : '지우기'}</button>
          </div>
        </Modal>
      )}

      {sampleOpen && (
        <Modal title="연습 자료 불러오기" onClose={() => setSampleOpen(false)}>
          <p className="mb-3 text-sm text-ink-soft">달을 고르면 가상의 4인 가족 지출 자료를 미리 보여 드려요. 확인 전에는 저장되지 않아요.</p>
          <div className="grid grid-cols-2 gap-2">
            {SAMPLE_MONTHS.map((ym) => (
              <button key={ym} type="button" className="btn-plain" onClick={() => pickSample(ym)}>{monthLabel(ym)}</button>
            ))}
          </div>
        </Modal>
      )}

      {preview && (
        <ImportPreview
          title={preview.title}
          rows={preview.rows}
          skipped={preview.skipped}
          existing={transactions}
          onConfirm={confirmImport}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  )
}
