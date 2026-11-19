-- 定期支出の自動記録で、紐づけていた口座が削除されていると、何も知らせずに
-- 「口座なしの支出」として記録されていた（残高が減らないことに気づきにくい）。
-- 戻り値に「口座が見つからず未反映だった件数」を足して、フロントで案内できるようにする。

drop function if exists public.apply_due_recurring(date);

create or replace function public.apply_due_recurring(p_today date default null)
returns jsonb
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
  v_asset_missing integer := 0;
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
            else
              v_asset_missing := v_asset_missing + 1;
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

  return jsonb_build_object('created', v_created, 'asset_missing', v_asset_missing);
end;
$$;

revoke all on function public.apply_due_recurring(date) from public, anon;
grant execute on function public.apply_due_recurring(date) to authenticated;
