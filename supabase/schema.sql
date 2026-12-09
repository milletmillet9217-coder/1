-- 가계부 앱: 거래 내역 표
-- Supabase 화면 > SQL Editor 에 붙여 넣고 Run 을 누르세요.
-- 새 표를 "만들기만" 합니다. 기존 데이터를 지우거나 바꾸지 않습니다.

create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  kind        text not null default '지출' check (kind in ('지출', '수입')),
  item        text not null check (char_length(item) between 1 and 60),
  amount      bigint not null check (amount > 0),
  category    text not null check (char_length(category) between 1 and 20),
  payment     text not null default '' check (char_length(payment) <= 20),
  created_at  timestamptz not null default now()
);

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

-- 권한(GRANT): 로그인한 사용자만 읽고 쓸 수 있다. 로그인 안 한 방문자(anon)는 아무것도 못 한다.
revoke all on public.transactions from anon;
grant select, insert, update, delete on public.transactions to authenticated;

-- 행 규칙(RLS): 각자 자기 기록만 보고, 넣고, 고치고, 지울 수 있다.
alter table public.transactions enable row level security;

drop policy if exists "내 기록만 보기" on public.transactions;
create policy "내 기록만 보기" on public.transactions
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "내 기록만 넣기" on public.transactions;
create policy "내 기록만 넣기" on public.transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "내 기록만 고치기" on public.transactions;
create policy "내 기록만 고치기" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "내 기록만 지우기" on public.transactions;
create policy "내 기록만 지우기" on public.transactions
  for delete to authenticated using ((select auth.uid()) = user_id);


-- ─────────────────────────────────────────────
-- 설정 표: 예산처럼 사용자마다 하나씩 갖는 값 (키 → 값)
-- 이것도 새 표를 "만들기만" 합니다.
create table if not exists public.settings (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key         text not null check (char_length(key) between 1 and 40),
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, key)
);

revoke all on public.settings from anon;
grant select, insert, update, delete on public.settings to authenticated;

alter table public.settings enable row level security;

drop policy if exists "내 설정만 보기" on public.settings;
create policy "내 설정만 보기" on public.settings
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "내 설정만 넣기" on public.settings;
create policy "내 설정만 넣기" on public.settings
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "내 설정만 고치기" on public.settings;
create policy "내 설정만 고치기" on public.settings
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "내 설정만 지우기" on public.settings;
create policy "내 설정만 지우기" on public.settings
  for delete to authenticated using ((select auth.uid()) = user_id);
