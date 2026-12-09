// 화면과 저장 코드가 함께 지키는 약속(타입) 모음

export type TxType = '지출' | '수입'

/** 거래 한 건 */
export interface Transaction {
  id: string
  /** 'YYYY-MM-DD' 형식의 날짜 글자 */
  date: string
  type: TxType
  /** 지출 내용 (예: 마트 장보기) */
  item: string
  /** 원 단위 정수, 항상 0보다 큼 */
  amount: number
  category: string
  /** 결제수단 (신용카드·체크카드·현금 등) */
  method: string
}

export type NewTransaction = Omit<Transaction, 'id'>

export interface AuthUser {
  id: string
  email: string
}

/** 저장소. Supabase가 연결되면 'supabase', 아니면 브라우저에 저장하는 'local'(체험 모드) */
export interface DataStore {
  mode: 'supabase' | 'local'
  /** local 모드에서는 항상 고정된 체험 사용자를 돌려준다 */
  getUser(): Promise<AuthUser | null>
  /** 로그인 상태가 바뀔 때 알려 준다. 돌려주는 함수를 부르면 구독을 끊는다 */
  onAuthChange(cb: (user: AuthUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string): Promise<{ needsEmailConfirm: boolean }>
  signOut(): Promise<void>
  /** 로그인한 사람의 모든 거래 (날짜 최신순) */
  list(): Promise<Transaction[]>
  add(items: NewTransaction[]): Promise<Transaction[]>
  update(id: string, patch: Partial<NewTransaction>): Promise<Transaction>
  remove(ids: string[]): Promise<void>
}

export type Tab = 'home' | 'list' | 'recap'
/** 각 화면(page)이 받는 값 */
export interface PageProps {
  go: (tab: Tab) => void
}
