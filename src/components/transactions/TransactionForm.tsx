import { useId, useState, type FormEvent } from 'react'
import type { NewTransaction, Transaction, TxType } from '../../lib/types'
import Modal from './Modal'

interface Props {
  /** 수정할 내역. 없으면 새로 추가 */
  editing: Transaction | null
  defaultDate: string
  categories: string[]
  methods: string[]
  onSubmit: (data: NewTransaction) => Promise<void>
  onClose: () => void
}

const BASE_CATEGORIES = ['식비', '교통', '생활', '문화']
const BASE_METHODS = ['신용카드', '체크카드', '현금', '계좌이체']
const merge = (a: string[], b: string[]) => [...new Set([...a, ...b])]
const fmtDigits = (s: string) => {
  const d = s.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
  return d ? Number(d).toLocaleString('ko-KR') : ''
}

export default function TransactionForm({ editing, defaultDate, categories, methods, onSubmit, onClose }: Props) {
  const uid = useId()
  const [date, setDate] = useState(editing?.date ?? defaultDate)
  const [type, setType] = useState<TxType>(editing?.type ?? '지출')
  const [item, setItem] = useState(editing?.item ?? '')
  const [amount, setAmount] = useState(editing ? editing.amount.toLocaleString('ko-KR') : '')
  const [category, setCategory] = useState(editing?.category ?? '')
  const [method, setMethod] = useState(editing?.method ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const n = Number(amount.replace(/\D/g, ''))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.date = '날짜를 골라 주세요.'
    if (!item.trim()) errs.item = '항목을 적어 주세요. 예: 마트 장보기'
    if (!amount.trim()) errs.amount = '금액을 적어 주세요.'
    else if (!Number.isSafeInteger(n) || n <= 0) errs.amount = '0보다 큰 숫자(원 단위)로 적어 주세요.'
    setErrors(errs)
    setSaveError('')
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      await onSubmit({
        date, type, item: item.trim(), amount: n,
        category: category.trim() || '기타',
        method: method.trim() || '기타',
      })
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '저장하지 못했어요. 잠시 뒤 다시 해 주세요.')
      setSaving(false)
    }
  }

  const err = (k: string) => errors[k] && <p id={`${uid}-${k}-err`} role="alert" className="mt-1 text-xs text-berry-deep">{errors[k]}</p>

  return (
    <Modal title={editing ? '내역 고치기' : '내역 추가'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <div>
          <label htmlFor={`${uid}-date`} className="label">날짜</label>
          <input id={`${uid}-date`} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)}
            aria-invalid={!!errors.date} aria-describedby={errors.date ? `${uid}-date-err` : undefined} />
          {err('date')}
        </div>

        <div>
          <span className="label">구분</span>
          <div role="radiogroup" aria-label="구분" className="grid grid-cols-2 gap-1 rounded-full bg-cream-dim p-1">
            {(['지출', '수입'] as TxType[]).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)}
                className={`cursor-pointer rounded-full py-1.5 text-sm font-medium transition ${type === t ? (t === '지출' ? 'bg-berry text-white' : 'bg-pine text-white') : 'text-ink-soft hover:text-ink'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor={`${uid}-item`} className="label">항목</label>
          <input id={`${uid}-item`} className="input" placeholder="예: 마트 장보기" value={item} maxLength={80}
            onChange={(e) => setItem(e.target.value)} aria-invalid={!!errors.item} aria-describedby={errors.item ? `${uid}-item-err` : undefined} />
          {err('item')}
        </div>

        <div>
          <label htmlFor={`${uid}-amount`} className="label">금액 (원)</label>
          <input id={`${uid}-amount`} className="input" inputMode="numeric" autoComplete="off" placeholder="예: 35,000" value={amount}
            onChange={(e) => setAmount(fmtDigits(e.target.value))} aria-invalid={!!errors.amount} aria-describedby={errors.amount ? `${uid}-amount-err` : undefined} />
          {err('amount')}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-cat`} className="label">카테고리</label>
            <input id={`${uid}-cat`} className="input" list={`${uid}-cats`} placeholder="비우면 '기타'" value={category}
              onChange={(e) => setCategory(e.target.value)} />
            <datalist id={`${uid}-cats`}>{merge(categories, BASE_CATEGORIES).map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label htmlFor={`${uid}-method`} className="label">결제수단</label>
            <input id={`${uid}-method`} className="input" list={`${uid}-methods`} placeholder="예: 신용카드" value={method}
              onChange={(e) => setMethod(e.target.value)} />
            <datalist id={`${uid}-methods`}>{merge(methods, BASE_METHODS).map((m) => <option key={m} value={m} />)}</datalist>
          </div>
        </div>

        {saveError && <p role="alert" className="rounded-xl bg-berry/10 px-3 py-2 text-sm text-berry-deep">{saveError}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-plain" onClick={onClose}>취소</button>
          <button type="submit" className="btn-berry" disabled={saving}>{saving ? '저장 중…' : editing ? '고치기' : '추가하기'}</button>
        </div>
      </form>
    </Modal>
  )
}
