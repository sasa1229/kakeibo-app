-- サブスク・定期支出の月初自動記録 + スマホ通知（Web Push）

-- ---------------------------------------------------------------
-- 1. 定期支出：支払日をなくし、対象月に入ったら1日付で自動記録する
-- ---------------------------------------------------------------
alter table public.recurring_schedules
  add column if not exists start_month text;

-- 既存データは、最終記録月（なければ今月）を周期の起点にする
update public.recurring_schedules
set start_month = coalesce(last_paid_month, to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM'))
where start_month is null;

-- カレンダー・予算画面の予定表示と自動記録の日付をそろえる
update public.recurring_schedules set payment_day = 1 where payment_day <> 1;

create or replace function public.apply_due_recurring(p_today date default null)
returns integer
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Tokyo')::date);
  v_current date := date_trunc('month', v_today::timestamp)::date;
  v_oldest date := (date_trunc('month', v_today::timestamp) - interval '11 months')::date;
  v_schedule record;
  v_interval integer;
  v_start date;
  v_first date;
  v_month date;
  v_last_done date;
  v_asset_found boolean;
  v_created integer := 0;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;

  for v_schedule in
    select * from public.recurring_schedules
    where user_id = v_user_id and coalesce(is_active, true)
    order by created_at, id
    for update
  loop
    v_interval := greatest(1, coalesce(v_schedule.payment_months, 1));
    v_start := to_date(
      coalesce(v_schedule.start_month, to_char(v_schedule.created_at at time zone 'Asia/Tokyo', 'YYYY-MM')) || '-01',
      'YYYY-MM-DD'
    );
    -- 長期間開いていなくても、さかのぼるのは直近12か月まで
    v_first := greatest(v_start, v_oldest);
    if v_schedule.last_paid_month is not null then
      v_first := greatest(
        v_first,
        (to_date(v_schedule.last_paid_month || '-01', 'YYYY-MM-DD') + interval '1 month')::date
      );
    end if;

    v_last_done := null;
    v_month := v_start;
    while v_month <= v_current loop
      if v_month >= v_first then
        if coalesce(v_schedule.is_credit, false) then
          insert into public.transactions (
            user_id, type, amount, category, memo, date,
            is_credit, credit_card, billing_month, is_paid, is_recurring
          ) values (
            v_user_id, 'credit', v_schedule.amount,
            coalesce(nullif(v_schedule.category, ''), 'その他'), v_schedule.name, v_month,
            true, v_schedule.credit_card, to_char(v_month + interval '1 month', 'YYYY-MM'), false, true
          );
        else
          v_asset_found := false;
          if v_schedule.asset_id is not null then
            perform id from public.assets
            where id = v_schedule.asset_id and user_id = v_user_id for update;
            v_asset_found := found;
            if v_asset_found then
              update public.assets
              set balance = coalesce(balance, 0) - v_schedule.amount
              where id = v_schedule.asset_id and user_id = v_user_id;
            end if;
          end if;
          insert into public.transactions (
            user_id, type, amount, category, memo, date, asset_id, is_recurring
          ) values (
            v_user_id, 'expense', v_schedule.amount,
            coalesce(nullif(v_schedule.category, ''), 'その他'), v_schedule.name, v_month,
            case when v_asset_found then v_schedule.asset_id else null end, true
          );
        end if;
        v_created := v_created + 1;
        v_last_done := v_month;
      end if;
      v_month := (v_month + make_interval(months => v_interval))::date;
    end loop;

    if v_last_done is not null then
      update public.recurring_schedules
      set last_paid_month = to_char(v_last_done, 'YYYY-MM')
      where id = v_schedule.id and user_id = v_user_id;
    end if;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.apply_due_recurring(date) from public, anon;
grant execute on function public.apply_due_recurring(date) to authenticated;

-- ---------------------------------------------------------------
-- 2. 通知設定
-- ---------------------------------------------------------------
create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  card_reminder_enabled boolean not null default false,
  card_reminder_days_before smallint not null default 3
    check (card_reminder_days_before between 0 and 14),
  updated_at timestamptz not null default now()
);

alter table public.notification_settings enable row level security;

drop policy if exists "users manage own notification_settings" on public.notification_settings;
create policy "users manage own notification_settings" on public.notification_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------
-- 3. Web Push の購読情報（端末ごと）
-- ---------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "users read own push_subscriptions" on public.push_subscriptions;
create policy "users read own push_subscriptions" on public.push_subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "users delete own push_subscriptions" on public.push_subscriptions;
create policy "users delete own push_subscriptions" on public.push_subscriptions
  for delete using (auth.uid() = user_id);

-- 登録・更新は関数経由のみ（同じ端末でアカウントを切り替えた場合に購読を引き継ぐため）
revoke insert, update on public.push_subscriptions from anon, authenticated;

create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception '通知の登録情報が不足しています';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (v_user_id, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh,
        auth = excluded.auth, user_agent = excluded.user_agent, created_at = now();
end;
$$;

revoke all on function public.register_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------
-- 4. 送信済みログ（同じ通知を二重に送らない）。Edge Function（service role）だけが使う
-- ---------------------------------------------------------------
create table if not exists public.notification_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  ref text not null,
  sent_on date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref, sent_on)
);

alter table public.notification_log enable row level security;
revoke all on public.notification_log from anon, authenticated;
