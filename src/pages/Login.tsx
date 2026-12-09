import { useState, type FormEvent } from 'react'
import { Lock, Mail, Snowflake, Sparkles } from 'lucide-react'
import { useLedger } from '../state/LedgerContext'

type Mode = 'signin' | 'signup'

export default function Login() {
  const { signIn, signUp } = useLedger()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const switchMode = (m: Mode) => { setMode(m); setError(null); if (m === 'signup') setInfo(null) }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pending) return
    setPending(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'signin') {
        await signIn(email.trim(), password)
      } else {
        const { needsEmailConfirm } = await signUp(email.trim(), password)
        if (needsEmailConfirm) {
          setInfo('가입 확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.')
          setPassword('')
          setMode('signin')
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.')
    } finally {
      setPending(false)
    }
  }

  const tabCls = (active: boolean) =>
    `flex-1 cursor-pointer rounded-full py-2 text-sm transition ${active ? 'bg-pine font-bold text-cream' : 'text-ink-soft hover:text-ink'}`

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <Sparkles aria-hidden className="twinkle mx-auto mb-2 text-gold" size={20} />
          <h1 className="title text-3xl text-gold-soft">🎄 가계부 앱</h1>
          <p className="mt-2 text-sm text-cream/70">한 해의 끝, 우리 집 살림을 따뜻하게 돌아봐요</p>
        </div>

        <div className="card">
          <div role="tablist" aria-label="로그인 또는 회원가입" className="mb-5 flex gap-1 rounded-full bg-ink/5 p-1">
            <button type="button" role="tab" aria-selected={mode === 'signin'} className={tabCls(mode === 'signin')} onClick={() => switchMode('signin')}>로그인</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={tabCls(mode === 'signup')} onClick={() => switchMode('signup')}>회원가입</button>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="label"><Mail size={12} className="mr-1 inline" />이메일</label>
              <input id="login-email" className="input" type="email" required autoComplete="email" placeholder="you@example.com"
                value={email} onChange={(e) => setEmail(e.target.value)} disabled={pending} />
            </div>
            <div>
              <label htmlFor="login-password" className="label"><Lock size={12} className="mr-1 inline" />비밀번호</label>
              <input id="login-password" className="input" type="password" required minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password} onChange={(e) => setPassword(e.target.value)} disabled={pending} />
              <p className="mt-1 text-xs text-ink-soft">6자 이상으로 입력해 주세요.</p>
            </div>

            {error && <p role="alert" className="rounded-xl bg-berry/10 px-3 py-2 text-sm text-berry-deep">{error}</p>}
            {info && <p role="status" className="rounded-xl bg-pine/10 px-3 py-2 text-sm text-pine">{info}</p>}

            <button type="submit" className="btn-berry w-full py-2.5" disabled={pending}>
              {pending ? '잠시만요…' : mode === 'signin' ? '로그인' : '회원가입'}
            </button>
          </form>
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-cream/50">
          <Snowflake size={12} aria-hidden />따뜻한 연말 보내세요
        </p>
      </div>
    </div>
  )
}
