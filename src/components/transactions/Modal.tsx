import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  /** 넓은 창이 필요할 때 */
  wide?: boolean
}

/** 크림색 종이 느낌의 대화상자. Esc·바깥 클릭으로 닫히고, 열리면 첫 입력칸에 초점이 간다 */
export default function Modal({ title, onClose, children, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = ref.current
    const first = root?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea') ??
      root?.querySelector<HTMLElement>('button:not([data-close])')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return }
      if (e.key !== 'Tab' || !root) return
      const items = [...root.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select, textarea')]
      if (items.length === 0) return
      const a = items[0], z = items[items.length - 1]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-night-950/75 p-3 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card max-h-[92vh] w-full overflow-y-auto border-t-4 border-gold ${wide ? 'max-w-xl' : 'max-w-md'}`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="title text-xl text-ink">✨ {title}</h2>
          <button type="button" data-close aria-label="닫기" onClick={onClose} className="rounded-full p-1.5 text-ink-soft hover:bg-ink/10">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
