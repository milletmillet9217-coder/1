import { useEffect, useMemo, useState } from 'react'
import { BarChart3, CalendarDays, CreditCard, Gift, Layers, Medal, Repeat, Snowflake, Sparkles, Trophy, TreePine, Wallet } from 'lucide-react'
import { useLedger } from '../state/LedgerContext'
import { colorFor, dayLabel, won } from '../lib/format'
import type { PageProps } from '../lib/types'
import StoryCard from '../components/recap/StoryCard'
import { CategoryStack, MonthlyBars } from '../components/recap/Charts'
import { computeRecap, yearsIn } from '../components/recap/compute'

export default function Recap({ go }: PageProps) {
  const { transactions, categories, loading, error } = useLedger()
  const years = useMemo(() => yearsIn(transactions), [transactions])
  const [picked, setPicked] = useState<string | null>(null)
  const year = picked && years.includes(picked) ? picked : years[0]
  useEffect(() => { if (picked && !years.includes(picked)) setPicked(null) }, [picked, years])

  const d = useMemo(() => (year ? computeRecap(transactions, year) : null), [transactions, year])

  if (loading && transactions.length === 0) {
    return <div className="card-dark text-center text-gold-soft"><Snowflake className="twinkle mx-auto mb-2" />결산을 준비하고 있어요…</div>
  }
  if (error) {
    return <div role="alert" className="rounded-2xl border border-berry/50 bg-berry/15 p-4 text-sm text-cream">내역을 불러오지 못했어요. {error}</div>
  }
  if (!d || d.count === 0) {
    return (
      <div className="card-dark py-14 text-center">
        <div className="twinkle text-5xl" aria-hidden>🎁</div>
        <h2 className="title mt-4 text-2xl text-gold-soft">아직 결산할 이야기가 없어요</h2>
        <p className="mt-2 text-sm text-cream/70">지출 내역을 하나둘 담아 두면, 연말에 따뜻한 결산 카드가 만들어져요.</p>
        <button className="btn-gold mt-6" onClick={() => go('list')}><Gift size={16} />내역 추가하러 가기</button>
      </div>
    )
  }

  const maxCat = d.catTotals[0]?.amount || 1

  return (
    <div className="space-y-5">
      {/* 연도 선택 */}
      <div className="flex items-center justify-end gap-2">
        <label className="flex items-center gap-2 rounded-full border border-gold/30 bg-night-800/70 px-3 py-1.5 text-sm text-gold-soft">
          <CalendarDays size={16} />
          <span className="sr-only">결산 연도</span>
          <select value={d.year} onChange={(e) => setPicked(e.target.value)} className="bg-transparent outline-none [&>option]:text-ink">
            {years.map((y) => <option key={y} value={y}>{y}년</option>)}
          </select>
        </label>
      </div>

      {/* 히어로 */}
      <section className="relative overflow-hidden rounded-3xl border border-gold/30 bg-gradient-to-br from-night-700 via-night-800 to-night-900 p-6 text-center shadow-xl shadow-black/30 sm:p-10">
        <Sparkles aria-hidden className="twinkle absolute left-5 top-5 text-gold" size={20} />
        <Snowflake aria-hidden className="twinkle absolute right-6 top-8 text-gold-soft/70" size={18} />
        <TreePine aria-hidden className="absolute bottom-4 right-5 text-pine/60" size={36} />
        <p className="text-sm text-gold-soft/80">올 한 해 수고 많으셨어요</p>
        <h2 className="title mt-2 text-2xl text-cream sm:text-3xl">{d.year}년, 우리 집 살림 돌아보기</h2>
        <p className="mt-6 text-xs text-cream/60">올해 쓴 돈 모두</p>
        <p className="title text-4xl text-gold sm:text-6xl">{won(d.total)}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
          <span className="rounded-full bg-night-950/50 px-4 py-1.5 text-gold-soft">지출 {d.count.toLocaleString('ko-KR')}건</span>
          <span className="rounded-full bg-night-950/50 px-4 py-1.5 text-gold-soft">기록한 달 {d.monthsRecorded}개월</span>
          {d.income > 0 && <span className="rounded-full bg-night-950/50 px-4 py-1.5 text-gold-soft">수입 {won(d.income)}</span>}
        </div>
      </section>

      {/* 월별 흐름 */}
      <StoryCard icon={<BarChart3 size={18} />} title="월별 지출 흐름" subtitle="가장 많이 쓴 달은 붉게 표시했어요">
        <MonthlyBars data={d} />
        <p className="mt-3 text-sm text-ink">
          {d.maxMonth >= 0 && <>가장 많이 쓴 달은 <b className="text-berry">{d.maxMonth + 1}월({won(d.monthTotals[d.maxMonth])})</b></>}
          {d.monthsRecorded > 1 && <>, 가장 아낀 달은 <b className="text-pine">{d.minMonth + 1}월({won(d.monthTotals[d.minMonth])})</b></>}
          {d.maxMonth >= 0 && '이에요.'}
        </p>
      </StoryCard>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 카테고리 TOP 5 */}
        <StoryCard icon={<Medal size={18} />} title="올해의 카테고리 TOP 5" subtitle="어디에 가장 많이 썼을까요?">
          <ol className="space-y-3">
            {d.catTotals.slice(0, 5).map((c, i) => (
              <li key={c.name}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium text-ink"><span className="mr-2 text-ink-soft">{i + 1}</span>{c.name}</span>
                  <span className="text-ink-soft"><b className="text-ink">{won(c.amount)}</b> · {c.share.toFixed(1)}%</span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-ink/10">
                  <div className="h-full rounded-full" style={{ width: `${(c.amount / maxCat) * 100}%`, background: colorFor(c.name, categories) }} />
                </div>
              </li>
            ))}
          </ol>
        </StoryCard>

        {/* 가장 큰 지출 */}
        <StoryCard icon={<Trophy size={18} />} title="올해 가장 큰 지출 TOP 3" subtitle="큰맘 먹고 쓴 순간들" tone="dark">
          <ol className="space-y-3">
            {d.topTx.map((t, i) => (
              <li key={t.id} className="flex items-center gap-3 rounded-xl bg-night-950/40 px-3 py-3">
                <span className="title grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold text-night-950">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-cream">{t.item}</p>
                  <p className="text-xs text-cream/60">{dayLabel(t.date)} · {t.category}</p>
                </div>
                <b className="title shrink-0 text-gold">{won(t.amount)}</b>
              </li>
            ))}
          </ol>
        </StoryCard>
      </div>

      {/* 재미있는 기록 */}
      <StoryCard icon={<Sparkles size={18} />} title="재미있는 기록" subtitle="올해 우리 집의 습관 엿보기">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Badge icon={<Repeat size={16} />} label="가장 자주 쓴 항목" value={d.freqItem?.name ?? '-'} sub={d.freqItem ? `${d.freqItem.count}번` : ''} />
          <Badge icon={<CalendarDays size={16} />} label="가장 많이 쓴 요일" value={d.topWeekday?.name ?? '-'} sub={d.topWeekday ? won(d.topWeekday.amount) : ''} />
          <Badge icon={<CreditCard size={16} />} label="가장 많이 쓴 결제수단" value={d.topMethod?.name ?? '-'} sub={d.topMethod ? won(d.topMethod.amount) : ''} />
          <Badge icon={<Wallet size={16} />} label="하루 평균 지출" value={won(d.dailyAvg)} sub="기록한 달 기준" />
        </div>
      </StoryCard>

      {/* 카테고리별 월간 변화 */}
      <StoryCard icon={<Layers size={18} />} title="카테고리별 월간 변화" subtitle="많이 쓴 카테고리 5개를 달마다 쌓아 봤어요" tone="dark">
        <CategoryStack data={d} categories={categories} spend={d.spend} />
      </StoryCard>

      {/* 마무리 */}
      <section className="relative overflow-hidden rounded-3xl border border-gold/40 bg-gradient-to-b from-berry-deep/80 to-night-900 p-8 text-center shadow-xl shadow-black/30">
        <div aria-hidden className="twinkle text-4xl">🎄✨</div>
        <p className="title mt-3 text-xl text-gold-soft sm:text-2xl">새해에도 알뜰하고 따뜻한 한 해 되세요</p>
        <p className="mt-2 text-sm text-cream/70">{d.year}년 한 해, 가계부를 쓰며 함께해 주셔서 고마워요.</p>
      </section>
    </div>
  )
}

function Badge({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-gold/40 bg-cream-dim/60 p-3">
      <p className="flex items-center gap-1.5 text-xs text-ink-soft"><span className="text-berry">{icon}</span>{label}</p>
      <p className="title mt-1 break-words text-lg text-ink">{value}</p>
      {sub && <p className="text-xs text-ink-soft">{sub}</p>}
    </div>
  )
}
