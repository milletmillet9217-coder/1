// 대시보드에 보여 줄 가상 지출 자료 (2026년 11월, 5건)
// 인터넷 없이도 열리도록 파일 안에 직접 적어 둔다. 금액은 원 단위 정수.
window.DASHBOARD_DATA = {
  year: 2026,
  month: 11,
  rows: [
    { date: '2026-11-03', kind: '지출', item: '마트 장보기', amount: 48000, category: '식비', payment: '체크카드' },
    { date: '2026-11-07', kind: '지출', item: '교통카드 충전', amount: 30000, category: '교통', payment: '신용카드' },
    { date: '2026-11-12', kind: '지출', item: '가족 외식', amount: 62000, category: '식비', payment: '신용카드' },
    { date: '2026-11-18', kind: '지출', item: '세탁 세제', amount: 18900, category: '생활', payment: '체크카드' },
    { date: '2026-11-25', kind: '지출', item: '영화 관람', amount: 28000, category: '문화', payment: '현금' },
  ],
};
