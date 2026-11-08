-- カード・後払いサービスごとの引き落とし日と引き落とし口座。
-- 口座はこれまで端末の localStorage だけに保存されていて、端末間で共有できず、サーバーの通知からも読めなかった。
alter table public.payment_services
  add column if not exists billing_day smallint,
  add column if not exists billing_asset_id uuid references public.assets(id) on delete set null;

alter table public.payment_services
  drop constraint if exists payment_services_billing_day_range;
alter table public.payment_services
  add constraint payment_services_billing_day_range
  check (billing_day is null or billing_day between 1 and 31);

-- 「クレカ支払日」の入力欄をなくすので、今あるカードには今の支払日を最初の値として入れる（通知を止めないため）
update public.payment_services s
set billing_day = p.credit_payday
from public.profiles p
where s.user_id = p.id
  and s.billing_day is null
  and p.credit_payday between 1 and 31;

-- 追加の給料日。profiles.payday は予算の基準として残す。形式: [{"name": "バイト", "day": 25}]
alter table public.profiles
  add column if not exists extra_paydays jsonb not null default '[]'::jsonb;

alter table public.profiles
  drop constraint if exists profiles_extra_paydays_is_array;
alter table public.profiles
  add constraint profiles_extra_paydays_is_array
  check (jsonb_typeof(extra_paydays) = 'array');
