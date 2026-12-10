# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# 이 폴더의 규칙

이 폴더는 비개발자가 만드는 웹 가계부 서비스입니다. AI는 목표에 맞게 알아서 판단해 코드를 작성해도 됩니다.

## 사용하는 기술

- 화면: HTML · CSS · JavaScript (빌드 없이 바로 배포되는 구성). 필요한 라이브러리는 CDN으로 불러온다.
- 서버 쪽 코드: Vercel 서버 함수(`api/` 폴더의 JavaScript 파일).
- 데이터 저장과 로그인: Supabase. 표 구조는 `supabase/schema.sql`.
- 배포: GitHub 저장소 → Vercel.

## 설명하는 방식

- 나는 개발자가 아니다. 무엇을 했는지 쉬운 말로 짧게 설명해 줘. 처음 나오는 용어는 한 줄로 풀어 줘.
- 끝나면 내가 화면에서 무엇을 확인하면 되는지 알려 줘.

## 키 규칙

- 비밀 키(서버에서만 쓰는 키)는 코드 파일에 직접 쓰지 않는다. Vercel 환경변수에서 읽는다.
- 환경변수 이름: Supabase 주소 = `SUPABASE_URL`, Supabase 공개용 키 = `SUPABASE_ANON_KEY`, Gemini 키 = `GEMINI_API_KEY`, 토스페이먼츠 시크릿 키 = `TOSS_SECRET_KEY`.
- Supabase 주소와 공개용 키(anon 또는 publishable)는 화면에 전달돼도 된다. service_role(secret) 키는 절대 화면 코드에 넣지 않는다.
- `.env` 파일은 압축·업로드·공유 대상에서 뺀다(`.gitignore`에 포함).

## Supabase 표를 만들 때

- 새 표를 만들면 권한(GRANT)과 행 규칙(RLS)을 함께 설정하는 SQL을 같이 만든다.
- 지우거나 바꾸는 SQL은 실행 전에 무엇이 바뀌는지 먼저 알려 줘.

화면과 브라우저 탭의 앱 이름은 **가계부 앱**으로 표시한다.

## 폴더 구성

- `index.html`, `style.css`, `app.js`: 화면과 동작.
- `api/config.js`: Vercel 환경변수에서 Supabase 주소·공개용 키를 화면에 전달. 설정이 없으면 앱은 "이 기기에만 저장" 모드(localStorage)로 동작한다.
- `features/`: 기능별 파일(예산 `budget`, 달력 `calendar`, 소비 분석 `insights`, 결산 카드 이미지 `sharecard`, 월별 대시보드·메뉴 전환 `dashboard`, 고정 지출 `recurring`, 저축 목표 `goals`, 통합 검색 `search`, 월별 추세 `trends`, 빠른 입력 `quickadd`, 데이터 관리 `datatools`, 카드 내역 가져오기 `cardimport` + 읽기 규칙 `cardparse`). 각 기능은 JS·CSS 한 쌍이고, `app.js` 맨 아래의 `window.Ledger` 창구(`Ledger.on('render', ...)` 등)만 써서 붙는다. 새 기능도 같은 방식으로 추가한다. 기록을 넣고·고치고·지울 때는 `Ledger.addRows / updateRows / removeRows`, 설정 저장은 `Ledger.settings`만 쓴다. 메뉴에 어떤 카드가 보일지는 `features/dashboard.js`의 `VIEWS` 표에서 정한다.
- `dashboard/index.html`, `dashboard/data.js`: 가상 지출 5건으로 만든 "지난달 지출" 대시보드. 인터넷 없이 더블클릭으로 열린다(밖에서 불러오는 글꼴·라이브러리 없음). 첫 화면 위쪽 "지난달 지출" 링크로 들어가고 "가계부로 돌아가기"로 돌아온다.
- `카드명세서-예시/`: 카드 내역 가져오기 연습용 가짜 자료(삼성카드 모양 엑셀, 신한카드 모양 CSV, 카드 문자). 입력 메뉴의 "카드 내역 가져오기"에 올려 볼 수 있다. 가맹점별로 기억한 카테고리는 설정 `merchantCats`에 저장된다.
- 로그인: 이메일·비밀번호, Google 로그인(`app.js`의 `setupGoogle`: Google이 그려 주는 버튼 → 받은 ID 토큰을 Supabase `signInWithIdToken`에 넘김. 보안 비밀번호를 쓰지 않고 Client ID만 쓴다. Client ID는 공개값이라 Vercel 환경변수 `GOOGLE_CLIENT_ID` → `/api/config`로 화면에 전달), 로그인 없이 체험하기 세 가지. Google 쪽 설정은 Google Cloud 프로젝트 `ledger-login-practice`(동의 화면: 외부·테스트 상태, 권한은 이메일·기본 프로필만)에 있고, 클라이언트 ID·시크릿은 Supabase 대시보드(Authentication → Sign In / Providers → Google)에만 저장한다. 코드·환경변수에는 넣지 않는다.
- AI 채팅: 화면은 `features/chat.js`·`chat.css`(오른쪽 아래 "AI에게 묻기", 로그인했을 때만 보임), 서버는 `api/chat.js`. 서버 함수가 로그인 토큰을 확인하고(없으면 401) 그 사람 권한으로 `transactions`의 최근 12개월 기록을 읽어 월·카테고리·결제수단·항목별 합계와 건수를 계산한 뒤, 그 요약만 Gemini(`gemini-3.5-flash-lite`)에 보낸다. 순위·금액 표는 서버가 계산한 값을 그대로 돌려주고 Gemini는 표 종류 선택과 설명만 한다. Gemini 키는 Vercel 환경변수 `GEMINI_API_KEY`(Production)와 내 컴퓨터의 `.env.local`에만 둔다. 로그인 상태는 `Ledger.on('auth', ...)`와 `Ledger.auth.token()`으로 받는다.
- 결제(토스페이먼츠, 테스트 결제만): "AI 상담 이용권 1,000원"을 결제해야 AI 채팅이 열린다. 화면은 `features/chat.js`(결제위젯 v2, 클라이언트 키는 토스 문서 코드 샘플의 `test_gck_docs_…` 키를 화면 코드에 둠), 서버는 `api/pay-confirm.js`(로그인 확인 → 금액이 1,000원인지·주문번호가 `chat-<내 ID>-…`인지 확인 → 토스 승인 → `payments` 표에 저장), `api/pay-status.js`(이용권 여부), 공용 도구 `api/_pay.js`. 채팅을 열 때는 `payments` 표만 믿지 않고 토스에 그 주문이 결제 완료인지 다시 묻는다. 시크릿 키는 `.env.local`과 Vercel 환경변수 `TOSS_SECRET_KEY`(Production)에만 두고, `test_`로 시작하지 않으면(예: live_) 결제 기능이 꺼진다. 결제 후 돌아오는 주소는 `/?pay=success`, `/?pay=fail`.
- `scripts/dev-server.js`: 내 컴퓨터에서 로그인 되는 상태로 앱을 띄우는 작은 서버(`node scripts/dev-server.js` → `http://localhost:3000`). `.env.local`의 Supabase 주소·공개용 키를 읽는다. 배포에는 포함되지 않는다.
- `supabase/schema.sql`: 거래 내역 표(`transactions`), 설정 표(`settings`, 예산 등 저장), 결제 기록 표(`payments`, 보기·넣기만 가능) + GRANT + RLS.
- `11월_가계지출.xlsx`, `월별지출-더보기/`: 연습용 엑셀. 앱의 "엑셀 가져오기"로 불러올 수 있다.
- `sample-data.json`: 위 엑셀 6개(204건)를 합쳐 변환한 파일. 앱의 "예시 자료 불러오기" 버튼이 읽는다. 엑셀을 바꾸면 이 파일도 다시 만들어야 한다.

## 엑셀 자료 형식

시트 이름은 `지출내역`, 첫 줄이 제목 줄이다. 열: 날짜 · 구분(지출/수입) · 항목 · 금액(원 단위 정수) · 카테고리 · 결제수단.

- 카테고리 목록은 코드에 고정하지 말고 데이터에서 읽어 온다(파일마다 종류가 다름).
- Windows 터미널에서 Python으로 한글을 출력할 때는 `PYTHONIOENCODING=utf-8`을 붙인다.

@AGENTS.md
