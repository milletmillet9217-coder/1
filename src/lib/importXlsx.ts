import { readSheet } from 'read-excel-file/browser'
import type { NewTransaction, TxType } from './types'

export const SAMPLE_MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']

export interface ParseResult {
  rows: NewTransaction[]
  skipped: number
}

const HEADERS = ['날짜', '구분', '항목', '금액', '카테고리', '결제수단'] as const
const REQUIRED = ['날짜', '항목', '금액'] as const

const pad = (n: number) => String(n).padStart(2, '0')

/** 엑셀 날짜 값을 'YYYY-MM-DD'로 바꾼다. 못 바꾸면 null */
export function toYmd(v: unknown): string | null {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null
    // read-excel-file은 UTC 자정으로 돌려주므로 UTC 기준으로 읽는다
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'number' && isFinite(v)) {
    // 엑셀 일련번호 (1900 체계): 25569 = 1970-01-01
    const d = new Date(Math.round((v - 25569) * 86400000))
    return toYmd(d)
  }
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
    if (!m) return null
    const y = +m[1], mo = +m[2], da = +m[3]
    const d = new Date(Date.UTC(y, mo - 1, da))
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== da) return null
    return `${y}-${pad(mo)}-${pad(da)}`
  }
  return null
}

function toAmount(v: unknown): number | null {
  let n: number
  if (typeof v === 'number') n = v
  else if (typeof v === 'string') n = Number(v.replace(/[,\s원]/g, ''))
  else return null
  if (!isFinite(n)) return null
  n = Math.round(Math.abs(n))
  return n > 0 ? n : null
}

const text = (v: unknown) => (v == null ? '' : String(v).trim())

/** 2차원 표(첫 줄이 제목 줄)를 거래 목록으로 바꾼다. 화면·파일과 무관한 순수 함수 */
export function mapRows(data: unknown[][]): ParseResult {
  const header = (data[0] ?? []).map(text)
  const idx = Object.fromEntries(HEADERS.map((h) => [h, header.indexOf(h)])) as Record<(typeof HEADERS)[number], number>
  const missing = REQUIRED.filter((h) => idx[h] < 0)
  if (missing.length > 0) {
    throw new Error(
      `엑셀 첫 줄에 ${missing.join(', ')} 열이 없습니다. 첫 줄은 ${HEADERS.join(' · ')} 순서의 제목 줄이어야 합니다.`,
    )
  }
  const cell = (r: unknown[], h: (typeof HEADERS)[number]) => (idx[h] >= 0 ? r[idx[h]] : undefined)

  const rows: NewTransaction[] = []
  let skipped = 0
  for (const r of data.slice(1)) {
    if (!r || r.every((c) => c == null || text(c) === '')) continue // 완전히 빈 줄은 건너뛴 걸로 세지 않는다
    const date = toYmd(cell(r, '날짜'))
    const item = text(cell(r, '항목'))
    const amount = toAmount(cell(r, '금액'))
    const typeText = text(cell(r, '구분')) || '지출'
    if (!date || !item || !amount || (typeText !== '지출' && typeText !== '수입')) {
      skipped++
      continue
    }
    rows.push({
      date,
      type: typeText as TxType,
      item,
      amount,
      category: text(cell(r, '카테고리')) || '기타',
      method: text(cell(r, '결제수단')),
    })
  }
  return { rows, skipped }
}

export async function parseLedgerFile(file: File | Blob): Promise<ParseResult> {
  let data: unknown[][]
  try {
    data = (await readSheet(file)) as unknown[][]
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했습니다. 파일이 맞는지, 손상되지 않았는지 확인해 주세요.')
  }
  return mapRows(data)
}

export async function loadSample(ym: string): Promise<ParseResult> {
  const res = await fetch(`/samples/${ym}.xlsx`)
  if (!res.ok) throw new Error(`${ym} 연습 파일을 불러오지 못했습니다.`)
  return parseLedgerFile(await res.blob())
}
