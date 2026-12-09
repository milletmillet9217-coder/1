/** 1234567 -> '1,234,567원' */
export const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`
/** 1234567 -> '123만' 처럼 짧게 (차트 축용) */
export const wonShort = (n: number) =>
  Math.abs(n) >= 10000 ? `${Math.round(n / 10000).toLocaleString('ko-KR')}만` : n.toLocaleString('ko-KR')
/** '2026-12' -> '2026년 12월' */
export const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`
/** '2026-12-24' -> '12월 24일 (목)' */
export const dayLabel = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00`)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`
}
/** Date -> 'YYYY-MM-DD' (내 컴퓨터 시간 기준) */
export const toYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const todayYmd = () => toYmd(new Date())

/** 차트·뱃지에 쓰는 연말 색 묶음. 카테고리 이름 순서대로 돌려 쓴다 */
export const PALETTE = ['#c8434a', '#2f6b55', '#e3b866', '#4f7cac', '#b5651d', '#7d5ba6', '#3d9b8f', '#d98c5f', '#8a9a5b', '#a23b72', '#5c6b73', '#e07a5f']
export const colorFor = (name: string, all: string[]) => {
  const i = all.indexOf(name)
  return PALETTE[(i < 0 ? 0 : i) % PALETTE.length]
}
