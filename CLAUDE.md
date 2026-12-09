# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# 이 폴더의 규칙

연말 분위기의 가계부 웹 서비스입니다. 화면과 브라우저 탭의 앱 이름은 **가계부 앱**으로 표시한다.

## 만드는 재료

- 화면: Vite + React + TypeScript + Tailwind CSS(v4). 차트는 Recharts, 아이콘은 lucide-react, 엑셀 읽기는 read-excel-file.
- 데이터 저장과 로그인: Supabase (`@supabase/supabase-js`).
- 배포: GitHub 저장소 → Vercel (Vite 프로젝트로 자동 인식).
- 서버 쪽 코드가 필요해지면 Vercel 서버 함수(`api/` 폴더)로 만든다.

## 명령

- `npm run dev`: 내 컴퓨터에서 미리보기 (http://localhost:5173)
- `npm run build`: 타입 검사 + 배포용 파일 만들기 (`dist/`)
- 테스트·린트 도구는 아직 없다.

## 구조

- `src/lib/types.ts`: 거래(Transaction)와 저장소(DataStore) 약속. 화면과 저장 코드가 모두 이 약속을 따른다.
- `src/lib/store.ts`: 저장소 구현. Supabase 환경변수가 있으면 Supabase에, 없으면 브라우저(localStorage)에 저장하는 "체험 모드"로 동작한다.
- `src/state/LedgerContext.tsx`: 로그인 상태와 거래 목록을 화면 전체에 나눠 주는 곳. 화면에서는 `useLedger()`만 쓴다.
- `src/pages/`: 화면(홈 대시보드, 내역, 연말 결산, 로그인).
- `supabase/schema.sql`: 표·권한(GRANT)·행 규칙(RLS)을 만드는 SQL.

## 설명하는 방식

- 나는 개발자가 아니다. 무엇을 했는지 쉬운 말로 짧게 설명해 줘. 처음 나오는 용어는 한 줄로 풀어 줘.
- 만든 뒤에는 내가 화면에서 무엇을 확인하면 되는지 알려 줘.

## 키 규칙

- 비밀 키(서버에서만 쓰는 키)는 코드 파일에 직접 쓰지 않는다. Vercel 환경변수에서 읽는다.
- 환경변수 이름은 이것으로 고정한다: Supabase 주소 = `VITE_SUPABASE_URL`, Supabase 공개용 키 = `VITE_SUPABASE_ANON_KEY`, Gemini 키 = `GEMINI_API_KEY`, 토스페이먼츠 시크릿 키 = `TOSS_SECRET_KEY`.
- Supabase 주소와 공개용 키(anon 또는 publishable)는 화면 코드에 들어가도 된다. Supabase의 service_role(비밀) 키는 `VITE_`로 시작하는 변수에 절대 넣지 않는다(화면에 그대로 노출된다).
- `.env` 파일은 git·압축·업로드·공유 대상에서 뺀다.

## Supabase 표를 만들 때

- 새 표를 만들면 권한(GRANT)과 행 규칙(RLS)을 함께 설정하는 SQL을 같이 만든다.
- 지우거나 바꾸는 SQL은 실행 전에 무엇이 바뀌는지 먼저 알려 준다.

## 연습 자료

- `11월_가계지출.xlsx`(12건), `월별지출-더보기/`(2026-07 ~ 10, 12월. 가상의 4인 가족, 각 파일 총지출 4,200,000원).
- 모든 파일이 같은 형식이다. 시트 이름은 `지출내역`, 첫 줄이 제목 줄. 열: 날짜 · 구분 · 항목 · 금액(원 단위 정수) · 카테고리 · 결제수단.
- 카테고리 목록은 코드에 고정하지 말고 자료에서 읽어 온다(파일마다 종류가 다르다).
- Windows 터미널에서 Python으로 한글을 출력할 때는 `PYTHONIOENCODING=utf-8`을 붙여야 글자가 깨지지 않는다.

@AGENTS.md
