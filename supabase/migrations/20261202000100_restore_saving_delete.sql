-- 貯金（type = 'saving'）の明細を削除したときに、口座の残高が元に戻らなくなっていたのを直す。
-- 20261120000300 / 20261120000500 で delete_transaction_with_balance を作り直した際、
-- 20260808000100 にあった「貯金の削除で、貯金先・元の口座の残高を戻す」分岐が抜け落ちていた。
-- （貯金の入金 create_goal_saving、貯金の引き出し create_goal_withdrawal の「口座に戻す」が対象）
-- 関数の形（引数）は 20261120000500 と同じで、貯金の分岐だけを戻している。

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
  elsif v_tx.type = 'saving' and v_tx.saving_mode is not null then
    -- 貯金先（asset_id）から金額を戻し、振替で入れた場合は元の口座（source_asset_id）へ返す。
    -- 引き出し（口座に戻す）は金額がマイナスなので、同じ式で逆向きに戻る
    perform id from public.assets
    where id in (v_tx.asset_id, v_tx.source_asset_id) and user_id = v_user_id
    order by id for update;
    update public.assets set balance = coalesce(balance, 0) - v_tx.amount
    where id = v_tx.asset_id and user_id = v_user_id;
    if v_tx.saving_mode = 'transfer' and v_tx.source_asset_id is not null then
      update public.assets set balance = coalesce(balance, 0) + v_tx.amount
      where id = v_tx.source_asset_id and user_id = v_user_id;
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
