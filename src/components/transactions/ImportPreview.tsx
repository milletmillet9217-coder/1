import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { NewTransaction, Transaction } from '../../lib/types'
import { monthLabel, won } from '../../lib/format'
import Modal from './Modal'

interface Props {
  title: string
  rows: NewTransaction[]
  skipped: number
  existing: Transaction[]
  onConfirm: (rows: NewTransaction[]) => Promise<void>
  onClose: () => void
}

export const dupKey = (t: { date: string; item: string; amount: number }) => `${t.date}|${t.item.trim()}|${t.amount}`

export default function ImportPreview({ title, rows, skipped, existing, onConfirm, onClose }: Props) {
  const [skipDup, setSkipDup] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const info = useMemo(() => {
    const keys = new Set(existing.map(dupKey))
    const isDup = rows.map((r) => keys.has(dupKey(r)))
    const months = [...new Set(rows.map((r) => r.date.slice(0, 7)))].sort()
    return { isDup, dupCount: isDup.filter(Boolean).length, months }
  }, [rows, existing])

  const toAdd = skipDup ? rows.filter((_, i) => !info.isDup[i]) : rows
  const total = toAdd.reduce((s, r) => s + (r.type === '수입' ? 0 : r.amount), 0)

  const go = async () => {
    setBusy(true); setError('')
    try { await onConfirm(toAdd) }
    catch (e) { setError(e instanceof Error ? e.message : '가져오지 못했어요.'); setBusy(false) }
  }

  return (
    <Modal title={title} onClose={onClose} wide>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-cream-dim p-3"><dt className="text-xs text-ink-soft">가져올 내역</dt><dd className="title text-lg">{toAdd.length}건</dd></div>
        <div className="rounded-xl bg-cream-dim p-3"><dt className="text-xs text-ink-soft">건너뛴 줄</dt><dd className="title text-lg">{skipped}줄</dd></div>
        <div className="rounded-xl bg-cream-dim p-3"><dt className="text-xs text-ink-soft">지출 합계</dt><dd className="title text-lg">{won(total)}</dd></div>
        <div className="rounded-xl bg-cream-dim p-3"><dt className="text-xs text-ink-soft">포함된 달</dt><dd className="text-sm font-medium">{info.months.map(monthLabel).join(', ') || '-'}</dd></div>
      </dl>
      {skipped > 0 && <p className="mt-2 text-xs text-ink-soft">날짜나 금액을 읽을 수 없는 {skipped}줄은 빼고 보여 드려요.</p>}

      {info.dupCount > 0 && (
        <div className="mt-3 rounded-xl border border-gold bg-gold-soft/50 p-3 text-sm">
          <p className="flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-berry-deep" />
            <span>같은 날짜·항목·금액의 내역이 이미 {info.dupCount}건 있어요. 그대로 가져오면 중복될 수 있어요.</span></p>
          <label className="mt-2 flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} className="h-4 w-4 accent-[#2f6b55]" />
            이미 있는 내역은 빼고 가져오기
          </label>
        </div>
      )}

      <p className="mt-4 text-xs font-medium text-ink-soft">미리보기 (처음 5건)</p>
      <ul className="mt-1 divide-y divide-ink/10 rounded-xl border border-ink/10 bg-white">
        {toAdd.slice(0, 5).map((r, i) => (
          <li key={i} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="min-w-0 truncate"><span className="text-xs text-ink-soft">{r.date.slice(5)}</span> {r.item}</span>
            <span className={`shrink-0 ${r.type === '수입' ? 'text-pine' : ''}`}>{r.type === '수입' ? '+' : ''}{won(r.amount)}</span>
          </li>
        ))}
        {toAdd.length === 0 && <li className="px-3 py-3 text-sm text-ink-soft">가져올 내역이 없어요.</li>}
      </ul>

      {error && <p role="alert" className="mt-3 rounded-xl bg-berry/10 px-3 py-2 text-sm text-berry-deep">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn-plain" onClick={onClose}>취소</button>
        <button type="button" className="btn-berry" disabled={busy || toAdd.length === 0} onClick={go}>
          {busy ? '가져오는 중…' : `${toAdd.length}건 가져오기`}
        </button>
      </div>
    </Modal>
  )
}
