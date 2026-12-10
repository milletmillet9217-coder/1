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


-- ─────────────────────────────────────────────
-- 결제 기록 표: AI 상담 이용권(1,000원) 결제가 승인되면 한 줄 저장한다.
-- 이것도 새 표를 "만들기만" 합니다.
-- 서버(api/pay-confirm.js)가 토스페이먼츠 승인을 마친 뒤 로그인한 사람의 권한으로 넣는다.
-- 채팅을 열 때는 이 표만 믿지 않고 토스에 그 주문이 결제 완료인지 다시 확인한다(api/_pay.js).
create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  order_id     text not null unique check (char_length(order_id) between 6 and 64),
  payment_key  text not null check (char_length(payment_key) between 1 and 200),
  product      text not null default 'ai_chat' check (product = 'ai_chat'),
  amount       integer not null check (amount = 1000),
  status       text not null check (status = 'DONE'),
  approved_at  timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

-- 권한(GRANT): 로그인한 사용자는 자기 결제 기록을 보고 넣기만 할 수 있다(고치기·지우기 없음).
revoke all on public.payments from anon;
revoke all on public.payments from authenticated;
grant select, insert on public.payments to authenticated;

-- 행 규칙(RLS): 자기 기록만 보고, 자기 주문번호(chat-<내 ID>-…)로만 넣을 수 있다.
alter table public.payments enable row level security;

drop policy if exists "내 결제만 보기" on public.payments;
create policy "내 결제만 보기" on public.payments
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "내 결제만 넣기" on public.payments;
create policy "내 결제만 넣기" on public.payments
  for insert to authenticated
  with check ((select auth.uid()) = user_id and order_id like 'chat-' || (select auth.uid())::text || '-%');
