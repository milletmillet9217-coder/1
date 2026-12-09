import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { colorFor, won, wonShort } from '../../lib/format'
import type { RecapData } from './compute'
import type { Transaction } from '../../lib/types'

const tip = {
  contentStyle: { background: '#fbf6ea', border: '1px solid #e3b86655', borderRadius: 12, color: '#23302b', fontSize: 12 },
  cursor: { fill: 'rgba(227,184,102,.15)' },
}

/** 월별 지출 막대 (가장 많이 쓴 달은 크랜베리 색) */
export function MonthlyBars({ data }: { data: RecapData }) {
  const rows = data.monthTotals.map((v, i) => ({ name: `${i + 1}월`, value: v, has: data.monthHas[i], i }))
  return (
    <div className="h-64 w-full" role="img" aria-label="월별 지출 막대 그래프">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#23302b18" />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5d6b64' }} axisLine={false} tickLine={false} interval={0} />
          <YAxis tick={{ fontSize: 11, fill: '#5d6b64' }} axisLine={false} tickLine={false} tickFormatter={(v) => wonShort(Number(v))} width={48} />
          <Tooltip {...tip} formatter={(v) => [won(Number(v)), '지출']} />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={28}>
            {rows.map((r) => (
              <Cell key={r.i} fill={r.i === data.maxMonth ? '#c8434a' : r.has ? '#2f6b55' : 'transparent'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** 상위 카테고리 월별 쌓은 막대 (나머지는 '기타 카테고리') */
export function CategoryStack({ data, categories, spend }: { data: RecapData; categories: string[]; spend: Transaction[] }) {
  const OTHER = '그 외'
  const rows = Array.from({ length: 12 }, (_, i) => {
    const r: Record<string, number | string> = { name: `${i + 1}월` }
    for (const c of [...data.stackCats, OTHER]) r[c] = 0
    return r
  })
  for (const t of spend) {
    const i = Number(t.date.slice(5, 7)) - 1
    if (i < 0 || i > 11) continue
    const key = data.stackCats.includes(t.category) ? t.category : OTHER
    rows[i][key] = (rows[i][key] as number) + t.amount
  }
  return (
    <div className="h-72 w-full" role="img" aria-label="카테고리별 월간 지출 쌓은 막대 그래프">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#fbf6ea22" />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#fbf6eacc' }} axisLine={false} tickLine={false} interval={0} />
          <YAxis tick={{ fontSize: 11, fill: '#fbf6eacc' }} axisLine={false} tickLine={false} tickFormatter={(v) => wonShort(Number(v))} width={48} />
          <Tooltip {...tip} formatter={(v, n) => [won(Number(v)), String(n)]} />
          <Legend wrapperStyle={{ fontSize: 12, color: '#fbf6ea' }} />
          {data.stackCats.map((c) => (
            <Bar key={c} dataKey={c} stackId="a" fill={colorFor(c, categories)} maxBarSize={28} />
          ))}
          <Bar dataKey={OTHER} stackId="a" fill="#8a9690" maxBarSize={28} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
