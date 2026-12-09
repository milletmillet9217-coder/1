import { useState } from 'react'
import { CalendarDays, Gift, Home, ListChecks, LogOut } from 'lucide-react'
import Snow from './components/Snow'
import { useLedger } from './state/LedgerContext'
import { monthLabel } from './lib/format'
import type { Tab } from './lib/types'
import Dashboard from './pages/Dashboard'
import Transactions from './pages/Transactions'
import Recap from './pages/Recap'
import Login from './pages/Login'

const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: '홈', icon: Home },
  { id: 'list', label: '내역', icon: ListChecks },
  { id: 'recap', label: '연말 결산', icon: Gift },
]

/** 꼬마전구 줄 장식 */
function Lights() {
  const colors = ['#e3b866', '#c8434a', '#7fc8a9', '#f3dca8', '#e07a5f']
  return (
    <div aria-hidden className="flex justify-between overflow-hidden px-2">
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          className="twinkle mt-[-3px] h-2 w-2 shrink-0 rounded-full"
          style={{
            background: colors[i % colors.length],
            boxShadow: `0 0 10px 2px ${colors[i % colors.length]}`,
            animation: `twinkle ${1.6 + (i % 5) * 0.4}s ease-in-out ${(i % 7) * 0.3}s infinite`,
          }}
        />
      ))}
    </div>
  )
}

export default function App() {
  const { mode, user, authReady, months, month, setMonth, signOut } = useLedger()
  const [tab, setTab] = useState<Tab>('home')

  if (!authReady) {
    return <div className="grid min-h-screen place-items-center text-gold-soft">불러오는 중…</div>
  }
  if (!user) {
    return (<><Snow /><div className="relative z-10"><Login /></div></>)
  }

  return (
    <>
      <Snow />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-5xl flex-col px-4 pb-24 sm:pb-10">
        <Lights />
        <header className="flex flex-wrap items-center justify-between gap-3 py-5">
          <div>
            <h1 className="title text-2xl text-gold-soft sm:text-3xl">🎄 가계부 앱</h1>
            <p className="mt-1 text-xs text-cream/60">한 해의 끝, 우리 집 살림을 따뜻하게 돌아봐요</p>
          </div>
          <div className="flex items-center gap-2">
            {tab !== 'recap' && (
              <label className="flex items-center gap-2 rounded-full border border-gold/30 bg-night-800/70 px-3 py-1.5 text-sm text-gold-soft">
                <CalendarDays size={16} />
                <span className="sr-only">보는 달</span>
                <select value={month} onChange={(e) => setMonth(e.target.value)} className="bg-transparent outline-none [&>option]:text-ink">
                  {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
              </label>
            )}
            {mode === 'supabase' ? (
              <button className="btn-ghost" onClick={() => signOut()} title={user.email}><LogOut size={15} />로그아웃</button>
            ) : (
              <span className="rounded-full bg-gold/15 px-3 py-1.5 text-xs text-gold-soft" title="Supabase 연결 전이라 이 브라우저에만 저장됩니다">체험 모드</span>
            )}
          </div>
        </header>

        <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-gold/20 bg-night-900/95 p-2 backdrop-blur sm:static sm:mb-5 sm:justify-start sm:gap-2 sm:rounded-full sm:border sm:bg-night-800/60 sm:p-1.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-full px-4 py-1.5 text-xs transition sm:flex-none sm:flex-row sm:gap-2 sm:text-sm ${tab === id ? 'bg-gold text-night-950 font-bold' : 'text-cream/70 hover:text-gold-soft'}`}
            >
              <Icon size={17} />{label}
            </button>
          ))}
        </nav>

        <main className="flex-1">
          {tab === 'home' && <Dashboard go={setTab} />}
          {tab === 'list' && <Transactions go={setTab} />}
          {tab === 'recap' && <Recap go={setTab} />}
        </main>
        <footer className="pt-8 text-center text-xs text-cream/40">가계부 앱 · 따뜻한 연말 보내세요 ✨</footer>
      </div>
    </>
  )
}
