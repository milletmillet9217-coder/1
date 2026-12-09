import type { Transaction } from '../../lib/types'
import { todayYmd } from '../../lib/format'

export interface RecapData {
  year: string
  spend: Transaction[]
  total: number
  count: number
  income: number
  /** 1~12월 지출 합계 (index 0 = 1월) */
  monthTotals: number[]
  /** 지출 기록이 있는 달인지 */
  monthHas: boolean[]
  monthsRecorded: number
  maxMonth: number // index, -1이면 없음
  minMonth: number
  catTotals: { name: string; amount: number; share: number }[]
  topTx: Transaction[]
  freqItem: { name: string; count: number } | null
  topWeekday: { name: string; amount: number } | null
  topMethod: { name: string; amount: number } | null
  dailyAvg: number
  /** 카테고리별 월간 변화에 쓰는 상위 카테고리 */
  stackCats: string[]
}

const WEEK = '일월화수목금토'

export function yearsIn(txs: Transaction[]): string[] {
  return [...new Set(txs.map((t) => t.date.slice(0, 4)))].sort().reverse()
}

function sumBy<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const m = new Map<string, number>()
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + val(r))
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

export function computeRecap(all: Transaction[], year: string): RecapData {
  const inYear = all.filter((t) => t.date.startsWith(year))
  const spend = inYear.filter((t) => t.type === '지출')
  const income = inYear.filter((t) => t.type === '수입').reduce((s, t) => s + t.amount, 0)
  const total = spend.reduce((s, t) => s + t.amount, 0)

  const monthTotals = Array<number>(12).fill(0)
  const monthHas = Array<boolean>(12).fill(false)
  for (const t of spend) {
    const i = Number(t.date.slice(5, 7)) - 1
    if (i < 0 || i > 11) continue
    monthTotals[i] += t.amount
    monthHas[i] = true
  }
  const recorded = monthHas.map((h, i) => (h ? i : -1)).filter((i) => i >= 0)
  const maxMonth = recorded.length ? recorded.reduce((a, b) => (monthTotals[b] > monthTotals[a] ? b : a)) : -1
  const minMonth = recorded.length ? recorded.reduce((a, b) => (monthTotals[b] < monthTotals[a] ? b : a)) : -1

  const catTotals = sumBy(spend, (t) => t.category || '기타', (t) => t.amount).map(([name, amount]) => ({
    name, amount, share: total ? (amount / total) * 100 : 0,
  }))

  const topTx = [...spend].sort((a, b) => b.amount - a.amount).slice(0, 3)

  const freq = sumBy(spend, (t) => t.item.trim(), () => 1)[0]
  const wd = sumBy(spend, (t) => WEEK[new Date(`${t.date}T00:00:00`).getDay()] + '요일', (t) => t.amount)[0]
  const md = sumBy(spend, (t) => t.method || '기타', (t) => t.amount)[0]

  // 하루 평균: 기록된 달의 날짜 수 (이번 달은 오늘까지만)
  const today = todayYmd()
  let days = 0
  for (const i of recorded) {
    const ym = `${year}-${String(i + 1).padStart(2, '0')}`
    const full = new Date(Number(year), i + 1, 0).getDate()
    // 이번 달이라도 오늘 이후 날짜의 기록(예정 지출·연습 자료)이 있으면 한 달 전체로 센다
    const hasFuture = spend.some((t) => t.date.startsWith(ym) && t.date > today)
    days += today.startsWith(ym) && !hasFuture ? Number(today.slice(8, 10)) : full
  }

  return {
    year, spend, total, count: spend.length, income,
    monthTotals, monthHas, monthsRecorded: recorded.length, maxMonth, minMonth,
    catTotals, topTx,
    freqItem: freq ? { name: freq[0], count: freq[1] } : null,
    topWeekday: wd ? { name: wd[0], amount: wd[1] } : null,
    topMethod: md ? { name: md[0], amount: md[1] } : null,
    dailyAvg: days ? total / days : 0,
    stackCats: catTotals.slice(0, 5).map((c) => c.name),
  }
}
