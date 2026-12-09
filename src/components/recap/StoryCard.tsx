import type { ReactNode } from 'react'

interface Props {
  icon: ReactNode
  title: string
  subtitle?: string
  /** cream = 크림 종이, dark = 어두운 유리 */
  tone?: 'cream' | 'dark'
  className?: string
  children: ReactNode
}

/** 결산의 한 장면을 담는 카드 */
export default function StoryCard({ icon, title, subtitle, tone = 'cream', className = '', children }: Props) {
  const dark = tone === 'dark'
  return (
    <section className={`${dark ? 'card-dark' : 'card'} ${className}`}>
      <header className="mb-4 flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${dark ? 'bg-gold/15 text-gold' : 'bg-berry/10 text-berry'}`}>
          {icon}
        </span>
        <div>
          <h2 className={`title text-lg ${dark ? 'text-gold-soft' : 'text-ink'}`}>{title}</h2>
          {subtitle && <p className={`text-xs ${dark ? 'text-cream/60' : 'text-ink-soft'}`}>{subtitle}</p>}
        </div>
      </header>
      {children}
    </section>
  )
}
