import { useMemo } from 'react'

/** 화면 뒤에 천천히 내리는 눈 */
export default function Snow({ count = 36 }: { count?: number }) {
  const flakes = useMemo(
    () => Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      size: 2 + Math.random() * 4,
      duration: 9 + Math.random() * 14,
      delay: -Math.random() * 20,
      drift: (Math.random() - 0.5) * 120,
      opacity: 0.35 + Math.random() * 0.5,
    })),
    [count],
  )
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {flakes.map((f) => (
        <span
          key={f.id}
          className="snowflake absolute top-0 rounded-full bg-white"
          style={{
            left: `${f.left}%`, width: f.size, height: f.size, opacity: f.opacity,
            animation: `snowfall ${f.duration}s linear ${f.delay}s infinite`,
            ['--drift' as string]: `${f.drift}px`,
          }}
        />
      ))}
    </div>
  )
}
