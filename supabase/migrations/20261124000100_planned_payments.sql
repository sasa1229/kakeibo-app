-- 「12月中に薬を買わないと」「12月15日に薬11000円払わないと」のような、まだ明細には
-- していない今後の支払い予定を管理するためのテーブル。残高やtransactionsには一切触れない、
-- 単純なチェックリスト（完了したら自分でAdd画面から明細を記録して、ここは済みにする運用）。
-- due_date（日付が決まっている）か due_month（月だけ決まっている）のどちらかを使う。

create table public.planned_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  memo text not null,
  amount integer not null,
  category text,
  due_date date,
  due_month text,
  is_done boolean default false,
  created_at timestamptz default now()
);

alter table public.planned_payments enable row level security;

create policy "users can manage own planned_payments" on public.planned_payments
  using (auth.uid() = user_id);

grant all on table public.planned_payments to anon;
grant all on table public.planned_payments to authenticated;
grant all on table public.planned_payments to service_role;
