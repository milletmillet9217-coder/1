import { createClient } from '@supabase/supabase-js'
import type { AuthUser, DataStore, NewTransaction, Transaction, TxType } from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// ---------- 공통 도우미 ----------

function friendlyAuthError(e: { message?: string } | null | undefined): Error {
  const msg = (e?.message ?? '').toLowerCase()
  if (msg.includes('invalid login credentials')) return new Error('이메일 또는 비밀번호가 맞지 않습니다.')
  if (msg.includes('already registered') || msg.includes('already been registered'))
    return new Error('이미 가입된 이메일입니다. 로그인해 주세요.')
  if (msg.includes('password') && (msg.includes('at least') || msg.includes('short') || msg.includes('weak')))
    return new Error('비밀번호가 너무 짧거나 약합니다. 6자 이상으로 입력해 주세요.')
  if (msg.includes('email not confirmed')) return new Error('이메일 인증이 아직 안 됐습니다. 메일함의 인증 링크를 눌러 주세요.')
  return new Error(`처리하지 못했습니다: ${e?.message ?? '알 수 없는 오류'}`)
}

function dbError(action: string, e: { message?: string } | null | undefined): Error {
  return new Error(`${action} 중 문제가 생겼습니다: ${e?.message ?? '알 수 없는 오류'}`)
}

interface Row {
  id: string
  date: string
  type: string
  item: string
  amount: number
  category: string
  method: string
}

const toTx = (r: Row): Transaction => ({
  id: r.id,
  date: String(r.date).slice(0, 10),
  type: (r.type === '수입' ? '수입' : '지출') as TxType,
  item: r.item,
  amount: r.amount,
  category: r.category,
  method: r.method ?? '',
})

// ---------- Supabase 저장소 ----------

function createSupabaseStore(supabaseUrl: string, key: string): DataStore {
  const sb = createClient(supabaseUrl, key)
  const toUser = (u: { id: string; email?: string | null } | null | undefined): AuthUser | null =>
    u ? { id: u.id, email: u.email ?? '' } : null

  return {
    mode: 'supabase',
    async getUser() {
      const { data } = await sb.auth.getSession()
      return toUser(data.session?.user)
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_event, session) => cb(toUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw friendlyAuthError(error)
    },
    async signUp(email, password) {
      const { data, error } = await sb.auth.signUp({ email, password })
      if (error) throw friendlyAuthError(error)
      return { needsEmailConfirm: !data.session }
    },
    async signOut() {
      const { error } = await sb.auth.signOut()
      if (error) throw friendlyAuthError(error)
    },
    async list() {
      const out: Transaction[] = []
      const size = 1000
      for (let from = 0; ; from += size) {
        const { data, error } = await sb
          .from('transactions')
          .select('id,date,type,item,amount,category,method')
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + size - 1)
        if (error) throw dbError('목록을 불러오는', error)
        const rows = (data ?? []) as Row[]
        out.push(...rows.map(toTx))
        if (rows.length < size) break
      }
      return out
    },
    async add(items) {
      const out: Transaction[] = []
      for (let i = 0; i < items.length; i += 500) {
        const chunk = items.slice(i, i + 500)
        const { data, error } = await sb
          .from('transactions')
          .insert(chunk)
          .select('id,date,type,item,amount,category,method')
        if (error) throw dbError('저장하는', error)
        out.push(...((data ?? []) as Row[]).map(toTx))
      }
      return out
    },
    async update(id, patch) {
      const { data, error } = await sb
        .from('transactions')
        .update(patch)
        .eq('id', id)
        .select('id,date,type,item,amount,category,method')
        .single()
      if (error) throw dbError('수정하는', error)
      return toTx(data as Row)
    },
    async remove(ids) {
      if (ids.length === 0) return
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await sb.from('transactions').delete().in('id', ids.slice(i, i + 200))
        if (error) throw dbError('삭제하는', error)
      }
    },
  }
}

// ---------- 체험(local) 저장소 ----------

const LS_KEY = 'gagyebu.transactions.v1'
const LOCAL_USER: AuthUser = { id: 'local', email: '체험 모드' }

function createLocalStore(): DataStore {
  const read = (): Transaction[] => {
    try {
      const raw = localStorage.getItem(LS_KEY)
      return raw ? (JSON.parse(raw) as Transaction[]) : []
    } catch {
      return []
    }
  }
  const write = (rows: Transaction[]) => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(rows))
    } catch {
      throw new Error('브라우저에 저장하지 못했습니다. 저장 공간이 가득 찼을 수 있습니다.')
    }
  }
  const byDateDesc = (a: Transaction, b: Transaction) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)

  return {
    mode: 'local',
    async getUser() {
      return LOCAL_USER
    },
    onAuthChange() {
      return () => {}
    },
    async signIn() {},
    async signUp() {
      return { needsEmailConfirm: false }
    },
    async signOut() {},
    async list() {
      return read().sort(byDateDesc)
    },
    async add(items: NewTransaction[]) {
      const created = items.map((t) => ({ ...t, id: crypto.randomUUID() }))
      write([...read(), ...created])
      return created
    },
    async update(id, patch) {
      const rows = read()
      const idx = rows.findIndex((r) => r.id === id)
      if (idx < 0) throw new Error('수정할 거래를 찾지 못했습니다.')
      const next = { ...rows[idx], ...patch, id }
      rows[idx] = next
      write(rows)
      return next
    },
    async remove(ids) {
      const set = new Set(ids)
      write(read().filter((r) => !set.has(r.id)))
    },
  }
}

export const store: DataStore = url && anonKey ? createSupabaseStore(url, anonKey) : createLocalStore()
