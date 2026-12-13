-- メール候補で「この利用先は定期支出」と選んだ利用先を覚えておく表。
-- 覚えた利用先（カード＋利用先の名前が同じ）のメールは、次から「定期支出と一致（記録不要）」に自動で分けられる。
-- 残高・明細には触れない。覚えさせた分は、画面から「覚えを解除」で取り消せる。
create table public.email_recurring_merchants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_name text,
  label_key text not null,
  created_at timestamptz not null default now()
);

-- 同じ（カード・利用先）は1回だけ覚える
create unique index email_recurring_merchants_key
  on public.email_recurring_merchants (user_id, coalesce(card_name, ''), label_key);

alter table public.email_recurring_merchants enable row level security;

create policy "users can manage own email_recurring_merchants" on public.email_recurring_merchants
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant all on table public.email_recurring_merchants to anon;
grant all on table public.email_recurring_merchants to authenticated;
grant all on table public.email_recurring_merchants to service_role;
