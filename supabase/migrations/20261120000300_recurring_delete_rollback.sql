-- 定期支出が自動記録した明細を手動で削除しても、recurring_schedules.last_paid_month が
-- その月で止まったままになり、スケジュールをオフ→オンしても二度とその月が記録されなかった。
-- 明細とスケジュールを紐づけて、削除時に「まだ残っている明細のうち一番新しい月」まで
-- last_paid_month を巻き戻すことで、次回の自動記録で再び対象になるようにする。

alter table public.transactions
  add column if not exists recurring_schedule_id uuid references public.recurring_schedules(id) on delete set null;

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
            is_credit, credit_card, billing_month, is_paid, is_recurring, recurring_schedule_id
          ) values (
            v_user_id, 'credit', v_schedule.amount,
            coalesce(nullif(v_schedule.category, ''), 'その他'), v_schedule.name, v_month,
            true, v_schedule.credit_card, to_char(v_month + interval '1 month', 'YYYY-MM'), false, true, v_schedule.id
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
            user_id, type, amount, category, memo, date, asset_id, is_recurring, recurring_schedule_id
          ) values (
            v_user_id, 'expense', v_schedule.amount,
            coalesce(nullif(v_schedule.category, ''), 'その他'), v_schedule.name, v_month,
            case when v_asset_found then v_schedule.asset_id else null end, true, v_schedule.id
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

create or replace function public.delete_transaction_with_balance(p_transaction_id uuid)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_tx record;
  v_pair record;
  v_delta numeric := 0;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  select * into v_tx from public.transactions
  where id = p_transaction_id and user_id = v_user_id for update;
  if not found then raise exception '対象明細が見つかりません'; end if;

  if v_tx.type in ('credit', 'deferred') and coalesce(v_tx.is_paid, false) then
    raise exception '支払い取消後に削除してください';
  end if;

  if v_tx.type in ('transfer_out', 'transfer_in') then
    select * into v_pair from public.transactions
    where user_id = v_user_id
      and type = case when v_tx.type = 'transfer_out' then 'transfer_in' else 'transfer_out' end
      and date = v_tx.date and amount = v_tx.amount and memo is not distinct from v_tx.memo
    order by id limit 1 for update;
    if not found then raise exception '対になる振替明細が見つかりません'; end if;

    perform id from public.assets where id in (v_tx.asset_id, v_pair.asset_id)
      and user_id = v_user_id order by id for update;
    update public.assets set balance = coalesce(balance, 0) + v_tx.amount
      where id = case when v_tx.type = 'transfer_out' then v_tx.asset_id else v_pair.asset_id end and user_id = v_user_id;
    update public.assets set balance = coalesce(balance, 0) - v_tx.amount
      where id = case when v_tx.type = 'transfer_in' then v_tx.asset_id else v_pair.asset_id end and user_id = v_user_id;
    delete from public.transactions where id in (v_tx.id, v_pair.id) and user_id = v_user_id;
    return;
  end if;

  if v_tx.type = 'payment' then
    if v_tx.asset_id is not null then
      perform id from public.assets where id = v_tx.asset_id and user_id = v_user_id for update;
      update public.assets set balance = coalesce(balance, 0) + v_tx.amount
      where id = v_tx.asset_id and user_id = v_user_id;
    end if;
    if v_tx.payment_ref_ids is not null then
      update public.transactions set is_paid = false
      where id = any(v_tx.payment_ref_ids) and user_id = v_user_id;
    end if;
  elsif v_tx.type = 'income' then v_delta := v_tx.amount;
  elsif v_tx.type = 'expense' then v_delta := -v_tx.amount;
  end if;

  if v_tx.asset_id is not null and v_delta <> 0 then
    perform id from public.assets where id = v_tx.asset_id and user_id = v_user_id for update;
    update public.assets set balance = coalesce(balance, 0) - v_delta
    where id = v_tx.asset_id and user_id = v_user_id;
  end if;
  delete from public.transactions where id = v_tx.id and user_id = v_user_id;

  -- 定期支出が記録した明細を削除した場合、残っている明細のうち一番新しい月まで
  -- last_paid_month を巻き戻し、次回の自動記録でその月がもう一度対象になるようにする
  if v_tx.recurring_schedule_id is not null then
    perform id from public.recurring_schedules
    where id = v_tx.recurring_schedule_id and user_id = v_user_id for update;
    if found then
      update public.recurring_schedules
      set last_paid_month = (
        select to_char(max(date), 'YYYY-MM')
        from public.transactions
        where recurring_schedule_id = v_tx.recurring_schedule_id and user_id = v_user_id
      )
      where id = v_tx.recurring_schedule_id and user_id = v_user_id;
    end if;
  end if;
end;
$$;

revoke all on function public.delete_transaction_with_balance(uuid) from public, anon;
grant execute on function public.delete_transaction_with_balance(uuid) to authenticated;
