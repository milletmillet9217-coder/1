바탕화면에 my-ledger 폴더를 만들고 CLAUDE.md와 11월_가계지출.xlsx를 복사해요.
더 연습할 월별 엑셀은 [월별지출-더보기](월별지출-더보기/) 폴더에 있어요.

---

# 가계부 앱 (연말 에디션)

수입·지출 기록, 카테고리 도넛 차트, 예산, 달력 보기, 소비 분석, 한 해 흐름 막대, 연말 결산(이미지 카드 저장), 엑셀 가져오기·CSV 내보내기가 있는 가계부입니다.

- 화면: `index.html` · `style.css` · `app.js`
- 기능별 파일: `features/` (예산 · 달력 · 소비 분석 · 결산 카드)
- 서버 함수: `api/config.js` (Vercel 환경변수 → 화면)
- 데이터베이스: `supabase/schema.sql` 을 Supabase SQL Editor에서 실행

## Vercel 환경변수

| 이름 | 값 |
|---|---|
| `SUPABASE_URL` | Supabase 프로젝트 주소 (https://xxxx.supabase.co) |
| `SUPABASE_ANON_KEY` | 공개용 키 (anon 또는 publishable). **secret / service_role 키는 넣지 않습니다.** |

환경변수가 없으면 앱은 "이 기기에만 저장" 모드로 동작합니다.
