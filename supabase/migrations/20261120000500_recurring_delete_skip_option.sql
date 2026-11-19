-- 定期支出の明細を削除したとき「もう一度記録してほしい（ミスで消した）」場合と
-- 「今月はこの支出自体をスキップしたい」場合の両方があるため、削除時に選べるようにする。
-- p_skip_recurring_rollback = true の場合は last_paid_month を巻き戻さず、
-- その月はもう記録しない（＝今までの通常削除と同じ、巻き戻しをしない）。
-- 省略時（false）は今までどおり巻き戻り、次回の自動記録で同じ月がもう一度記録される。
--
-- 引数を1つ増やすのは create or replace では元の関数を置き換えられず（別の多重定義として
-- 残ってしまう）ため、先に古い1引数版を明示的に削除してから作り直す。

drop function if exists public.delete_transaction_with_balance(uuid);
drop function if exists public.delete_transaction_with_advance(uuid);

create or replace function public.delete_transaction_with_balance(
  p_transaction_id uuid,
  p_skip_recurring_rollback boolean default false
)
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
  -- （p_skip_recurring_rollback = true の場合は、今月はスキップしたいという意思表示なので巻き戻さない）
  if v_tx.recurring_schedule_id is not null and not p_skip_recurring_rollback then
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

revoke all on function public.delete_transaction_with_balance(uuid, boolean) from public, anon;
grant execute on function public.delete_transaction_with_balance(uuid, boolean) to authenticated;

create or replace function public.delete_transaction_with_advance(
  p_transaction_id uuid,
  p_skip_recurring_rollback boolean default false
)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_receipt record;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;

  perform id from public.transactions where id = p_transaction_id and user_id = v_user_id for update;
  if not found then raise exception '対象の明細が見つかりません'; end if;

  for v_receipt in
    select * from public.advance_receipts
    where transaction_id = p_transaction_id and user_id = v_user_id
    order by id for update
  loop
    if v_receipt.asset_id is not null then
      perform id from public.assets where id = v_receipt.asset_id and user_id = v_user_id for update;
      update public.assets set balance = coalesce(balance, 0) - v_receipt.amount
      where id = v_receipt.asset_id and user_id = v_user_id;
    end if;
    delete from public.advance_receipts where id = v_receipt.id and user_id = v_user_id;
  end loop;

  perform public.delete_transaction_with_balance(p_transaction_id, p_skip_recurring_rollback);
end;
$$;

revoke all on function public.delete_transaction_with_advance(uuid, boolean) from public, anon;
grant execute on function public.delete_transaction_with_advance(uuid, boolean) to authenticated;
