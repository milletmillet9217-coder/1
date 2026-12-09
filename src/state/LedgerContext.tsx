import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { store } from '../lib/store'
import type { AuthUser, NewTransaction, Transaction } from '../lib/types'
import { todayYmd } from '../lib/format'

interface Ledger {
  mode: 'supabase' | 'local'
  user: AuthUser | null
  /** 로그인 여부 확인이 끝났는지 */
  authReady: boolean
  /** 모든 거래 (날짜 최신순) */
  transactions: Transaction[]
  loading: boolean
  error: string | null
  /** 자료가 있는 달 목록 'YYYY-MM' (최신순). 이번 달은 항상 들어 있다 */
  months: string[]
  /** 지금 보고 있는 달 'YYYY-MM' */
  month: string
  setMonth: (ym: string) => void
  /** 지금 보고 있는 달의 거래 */
  monthTransactions: Transaction[]
  /** 자료에 나온 카테고리·결제수단 목록 (가나다순) */
  categories: string[]
  methods: string[]
  add: (items: NewTransaction[]) => Promise<void>
  update: (id: string, patch: Partial<NewTransaction>) => Promise<void>
  remove: (ids: string[]) => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<{ needsEmailConfirm: boolean }>
  signOut: () => Promise<void>
}

const Ctx = createContext<Ledger | null>(null)
const sortTx = (a: Transaction, b: Transaction) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))

export function LedgerProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [month, setMonth] = useState(todayYmd().slice(0, 7))

  useEffect(() => {
    let alive = true
    store.getUser().then((u) => { if (alive) { setUser(u); setAuthReady(true) } })
      .catch(() => alive && setAuthReady(true))
    const off = store.onAuthChange((u) => { setUser(u); setAuthReady(true) })
    return () => { alive = false; off() }
  }, [])

  const userId = user?.id
  useEffect(() => {
    if (!userId) { setTransactions([]); return }
    let alive = true
    setLoading(true)
    store.list()
      .then((rows) => { if (alive) { setTransactions([...rows].sort(sortTx)); setError(null) } })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [userId])

  const add = useCallback(async (items: NewTransaction[]) => {
    const created = await store.add(items)
    setTransactions((prev) => [...created, ...prev].sort(sortTx))
  }, [])
  const update = useCallback(async (id: string, patch: Partial<NewTransaction>) => {
    const next = await store.update(id, patch)
    setTransactions((prev) => prev.map((t) => (t.id === id ? next : t)).sort(sortTx))
  }, [])
  const remove = useCallback(async (ids: string[]) => {
    await store.remove(ids)
    setTransactions((prev) => prev.filter((t) => !ids.includes(t.id)))
  }, [])

  const value = useMemo<Ledger>(() => {
    const thisMonth = todayYmd().slice(0, 7)
    const months = [...new Set([thisMonth, month, ...transactions.map((t) => t.date.slice(0, 7))])].sort().reverse()
    return {
      mode: store.mode, user, authReady, transactions, loading, error,
      months, month, setMonth,
      monthTransactions: transactions.filter((t) => t.date.startsWith(month)),
      categories: uniq(transactions.map((t) => t.category)),
      methods: uniq(transactions.map((t) => t.method)),
      add, update, remove,
      signIn: (e, p) => store.signIn(e, p),
      signUp: (e, p) => store.signUp(e, p),
      signOut: () => store.signOut(),
    }
  }, [user, authReady, transactions, loading, error, month, add, update, remove])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLedger() {
  const v = useContext(Ctx)
  if (!v) throw new Error('LedgerProvider 안에서만 쓸 수 있습니다')
  return v
}
