import { useMemo, type ReactNode } from 'react'
import {
  Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import { CalendarClock, CreditCard, PieChart as PieIcon, Sparkles, TrendingUp, Trophy } from 'lucide-react'
import { useLedger } from '../state/LedgerContext'
import { colorFor, dayLabel, monthLabel, won, wonShort } from '../lib/format'
import type { PageProps } from '../lib/types'

const shiftMonth = (ym: string, delta: number) => {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const daysIn = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()
const tipStyle = { borderRadius: 12, border: '1px solid #e3b866', background: '#fbf6ea', color: '#23302b' }
const tipFmt = (v: unknown) => won(Number(v))

function Section({ icon, title, children, className = '' }: { icon: ReactNode; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      <h2 className="title mb-4 flex items-center gap-2 text-lg text-ink">
        <span className="text-berry">{icon}</span>{title}
      </h2>
      {children}
    </section>
  )
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: 'big' }) {
  return (
    <div className={`card ${tone === 'big' ? 'sm:col-span-2' : ''}`}>
      <p className="text-xs font-medium text-ink-soft">{label}</p>
      <p className={`title mt-1 text-ink ${tone === 'big' ? 'text-3xl sm:text-4xl' : 'text-xl'}`}>{value}</p>
      {sub && <div className="mt-1 text-xs text-ink-soft">{sub}</div>}
    </div>
  )
}

export default function Dashboard({ go }: PageProps) {
  const { transactions, monthTransactions, month, categories, loading, error } = useLedger()

  const d = useMemo(() => {
    const spend = monthTransactions.filter((t) => t.type === '지출')
    const income = monthTransactions.filter((t) => t.type === '수입')
    const total = spend.reduce((s, t) => s + t.amount, 0)
    const incomeTotal = income.reduce((s, t) => s + t.amount, 0)

    const byCat = new Map<string, number>()
    const byMethod = new Map<string, number>()
    const byDay = new Map<number, number>()
    for (const t of spend) {
      byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount)
      byMethod.set(t.method, (byMethod.get(t.method) ?? 0) + t.amount)
      const day = Number(t.date.slice(8, 10))
      byDay.set(day, (byDay.get(day) ?? 0) + t.amount)
    }
    const rank = (m: Map<string, number>) => [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

    const n = daysIn(month)
    const daily = Array.from({ length: n }, (_, i) => ({ day: i + 1, value: byDay.get(i + 1) ?? 0 }))

    const monthTotal = (ym: string) => transactions.filter((t) => t.type === '지출' && t.date.startsWith(ym)).reduce((s, t) => s + t.amount, 0)
    const hasMonth = (ym: string) => transactions.some((t) => t.type === '지출' && t.date.startsWith(ym))
    const prev = shiftMonth(month, -1)
    const prevTotal = monthTotal(prev)
    const trend = Array.from({ length: 6 }, (_, i) => {
      const ym = shiftMonth(month, i - 5)
      return { ym, label: `${Number(ym.slice(5, 7))}월`, value: monthTotal(ym), has: hasMonth(ym) }
    }).filter((x, i, arr) => x.has || arr.slice(i + 1).some((y) => y.has))

    return {
      spend, total, incomeTotal, hasIncome: income.length > 0,
      cats: rank(byCat), methods: rank(byMethod), daily,
      top5: [...spend].sort((a, b) => b.amount - a.amount).slice(0, 5),
      avg: n > 0 ? total / n : 0, days: n,
      prevTotal, hasPrev: hasMonth(prev), trend,
    }
  }, [transactions, monthTransactions, month])

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <p className="text-center text-sm text-gold-soft">불러오는 중…</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-night-800/70" />)}
        </div>
        <div className="h-64 animate-pulse rounded-2xl bg-night-800/70" />
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-berry/60 bg-berry/20 p-4 text-sm text-cream">
        <p className="font-bold">내역을 불러오지 못했어요</p>
        <p className="mt-1 text-cream/80">{error}</p>
      </div>
    )
  }

  if (monthTransactions.length === 0) {
    const none = transactions.length === 0
    return (
      <div className="card mx-auto max-w-xl text-center">
        <div className="text-4xl" aria-hidden>🎁</div>
        <h2 className="title mt-2 text-xl">
          {none ? '아직 가계부가 비어 있어요' : `${monthLabel(month)}에는 아직 내역이 없어요`}
        </h2>
        <p className="mt-2 text-sm text-ink-soft">
          {none
            ? '내역 탭에서 연습용 자료를 불러오거나, 엑셀 파일을 올려서 시작해 보세요. 직접 한 건씩 적어도 좋아요.'
            : '다른 달을 골라 보거나, 이 달의 첫 내역을 적어 보세요.'}
        </p>
        <button className="btn-gold mt-4" onClick={() => go('list')}>내역 추가하러 가기</button>
      </div>
    )
  }

  const diff = d.total - d.prevTotal
  const pct = d.prevTotal > 0 ? (diff / d.prevTotal) * 100 : 0
  const up = diff > 0
  const maxCat = d.cats[0]?.value || 1
  const maxMethod = d.methods[0]?.value || 1

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          tone="big"
          label={`${monthLabel(month)} 총지출`}
          value={won(d.total)}
          sub={d.hasPrev && d.prevTotal > 0 ? (
            <span className={`font-medium ${up ? 'text-berry-deep' : 'text-pine'}`}>
              {diff === 0 ? '지난달과 같아요' : `${up ? '▲' : '▼'} 지난달보다 ${Math.abs(pct).toFixed(1)}% (${won(Math.abs(diff))}) ${up ? '늘었어요' : '줄었어요'}`}
            </span>
          ) : '지난달 자료가 없어 비교는 건너뛰었어요'}
        />
        {d.hasIncome && <Stat label="총수입" value={won(d.incomeTotal)} />}
        <Stat label="거래 건수" value={`${monthTransactions.length.toLocaleString('ko-KR')}건`} />
        <Stat label="하루 평균 지출" value={won(d.avg)} sub={`${d.days}일 기준`} />
      </div>

      {d.spend.length === 0 ? (
        <div className="card text-center text-sm text-ink-soft">이 달에는 지출 내역이 없어요. 수입만 기록되어 있어요.</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section icon={<PieIcon size={18} />} title="카테고리별 지출">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={d.cats} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="90%" paddingAngle={2} stroke="#fbf6ea">
                    {d.cats.map((c) => <Cell key={c.name} fill={colorFor(c.name, categories)} />)}
                  </Pie>
                  <Tooltip formatter={tipFmt} contentStyle={tipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-3 space-y-2.5">
              {d.cats.map((c) => {
                const color = colorFor(c.name, categories)
                return (
                  <li key={c.name}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2 text-ink">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{c.name}
                      </span>
                      <span className="text-ink">
                        {won(c.value)} <span className="text-xs text-ink-soft">({((c.value / d.total) * 100).toFixed(1)}%)</span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-cream-dim">
                      <div className="h-full rounded-full" style={{ width: `${(c.value / maxCat) * 100}%`, background: color }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </Section>

          <div className="space-y-4">
            <Section icon={<CalendarClock size={18} />} title="날짜별 지출 흐름">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.daily} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#23302b" strokeOpacity={0.08} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#5d6b64' }} tickLine={false} axisLine={false} interval={4} tickFormatter={(v) => `${v}일`} />
                    <YAxis tick={{ fontSize: 11, fill: '#5d6b64' }} tickLine={false} axisLine={false} tickFormatter={(v) => wonShort(Number(v))} width={48} />
                    <Tooltip formatter={tipFmt} labelFormatter={(l) => `${l}일`} contentStyle={tipStyle} cursor={{ fill: '#e3b866', fillOpacity: 0.15 }} />
                    <Bar dataKey="value" name="지출" fill="#c8434a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Section>

            <Section icon={<CreditCard size={18} />} title="결제수단별 지출">
              <ul className="space-y-2.5">
                {d.methods.map((m) => (
                  <li key={m.name}>
                    <div className="flex justify-between text-sm text-ink">
                      <span>{m.name}</span><span>{won(m.value)}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-cream-dim">
                      <div className="h-full rounded-full bg-pine" style={{ width: `${(m.value / maxMethod) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          <Section icon={<Trophy size={18} />} title="큰 지출 TOP 5">
            <ol className="divide-y divide-ink/10">
              {d.top5.map((t, i) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <span className="title grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold/30 text-sm text-ink">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{t.item}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                      {dayLabel(t.date)}
                      <span className="rounded-full px-2 py-0.5 text-white" style={{ background: colorFor(t.category, categories) }}>{t.category}</span>
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-berry-deep">{won(t.amount)}</span>
                </li>
              ))}
            </ol>
          </Section>

          <Section icon={<TrendingUp size={18} />} title="최근 6개월 추이">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.trend} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#23302b" strokeOpacity={0.08} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#5d6b64' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#5d6b64' }} tickLine={false} axisLine={false} tickFormatter={(v) => wonShort(Number(v))} width={48} />
                  <Tooltip formatter={tipFmt} contentStyle={tipStyle} cursor={{ fill: '#e3b866', fillOpacity: 0.15 }} />
                  <Bar dataKey="value" name="지출" radius={[6, 6, 0, 0]}>
                    {d.trend.map((x) => <Cell key={x.ym} fill={x.ym === month ? '#e3b866' : '#2f6b55'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 flex items-center gap-1 text-xs text-ink-soft"><Sparkles size={12} className="text-gold" />금빛 막대가 지금 보고 있는 달이에요</p>
          </Section>
        </div>
      )}
    </div>
  )
}
