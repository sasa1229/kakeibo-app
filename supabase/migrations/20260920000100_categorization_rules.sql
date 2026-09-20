-- 自動分類ルール：メモに keyword を含む明細のカテゴリを category にする。
-- 上（sort_order が小さい）から順に評価し、最初に一致したルールを使う。
create table if not exists public.categorization_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  keyword text not null check (char_length(btrim(keyword)) between 1 and 50),
  type text not null check (type in ('expense', 'income')),
  category text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists categorization_rules_unique_keyword
  on public.categorization_rules (user_id, type, keyword);

alter table public.categorization_rules enable row level security;

drop policy if exists "users manage own categorization_rules" on public.categorization_rules;
create policy "users manage own categorization_rules" on public.categorization_rules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.categorization_rules from anon;
