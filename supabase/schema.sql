-- 가계부 앱 저장소 만들기
-- Supabase 화면의 SQL Editor에 통째로 붙여 넣고 Run 을 누르세요.
-- 여러 번 실행해도 안전합니다(기존 데이터는 지워지지 않습니다).

-- 1) 거래 표 만들기
create table if not exists public.transactions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date       date not null,
  type       text not null default '지출' check (type in ('지출', '수입')),
  item       text not null,
  amount     integer not null check (amount > 0),
  category   text not null default '기타',
  method     text not null default '',
  created_at timestamptz default now()
);

-- 2) 내 거래를 날짜순으로 빨리 찾기 위한 색인
create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

-- 3) 행 규칙(RLS): 로그인한 본인의 거래만 보고 쓸 수 있게 잠그기
alter table public.transactions enable row level security;

drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4) 권한(GRANT): 로그인한 사용자만 읽고 쓰기, 로그인 안 한 사람은 접근 불가
grant select, insert, update, delete on public.transactions to authenticated;
revoke all on public.transactions from anon;
