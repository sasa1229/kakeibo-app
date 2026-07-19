create or replace function public.create_transaction_with_balance(
  p_type text, p_amount numeric, p_date date, p_category text,
  p_memo text, p_asset_id uuid
)
returns uuid
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
  v_delta numeric;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_type not in ('income', 'expense') then raise exception '収入または支出を指定してください'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '金額は1以上にしてください'; end if;

  if p_asset_id is not null then
    perform id from public.assets where id = p_asset_id and user_id = v_user_id for update;
    if not found then raise exception '指定された資産が見つかりません'; end if;
    v_delta := case when p_type = 'income' then p_amount else -p_amount end;
    update public.assets set balance = coalesce(balance, 0) + v_delta
    where id = p_asset_id and user_id = v_user_id;
  end if;

  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id)
  values (v_user_id, p_type, p_amount, p_date, p_category, p_memo, p_asset_id)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.update_transaction_with_balance(
  p_transaction_id uuid, p_type text, p_amount numeric, p_date date,
  p_category text, p_memo text, p_asset_id uuid, p_receipt_url text
)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_old record;
  v_old_delta numeric := 0;
  v_new_delta numeric := 0;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '金額は1以上にしてください'; end if;

  select * into v_old from public.transactions
  where id = p_transaction_id and user_id = v_user_id for update;
  if not found then raise exception '対象明細が見つかりません'; end if;
  if v_old.type in ('transfer_out', 'transfer_in', 'payment') then
    raise exception '振替・支払い履歴は専用操作から変更してください';
  end if;
  if v_old.type in ('credit', 'deferred') and coalesce(v_old.is_paid, false) then
    raise exception '支払い取消後に編集してください';
  end if;

  perform id from public.assets
  where id in (v_old.asset_id, p_asset_id) and user_id = v_user_id
  order by id for update;
  if p_asset_id is not null and not exists (
    select 1 from public.assets where id = p_asset_id and user_id = v_user_id
  ) then raise exception '指定された資産が見つかりません'; end if;

  if v_old.type = 'income' then v_old_delta := v_old.amount;
  elsif v_old.type = 'expense' then v_old_delta := -v_old.amount;
  end if;
  if p_type = 'income' then v_new_delta := p_amount;
  elsif p_type = 'expense' then v_new_delta := -p_amount;
  end if;

  if v_old.asset_id is not null and v_old_delta <> 0 then
    update public.assets set balance = coalesce(balance, 0) - v_old_delta
    where id = v_old.asset_id and user_id = v_user_id;
  end if;
  if p_asset_id is not null and v_new_delta <> 0 then
    update public.assets set balance = coalesce(balance, 0) + v_new_delta
    where id = p_asset_id and user_id = v_user_id;
  end if;

  update public.transactions set
    type = p_type, amount = p_amount, date = p_date, category = p_category,
    memo = p_memo, asset_id = p_asset_id, receipt_url = p_receipt_url,
    updated_at = now()
  where id = p_transaction_id and user_id = v_user_id;
end;
$$;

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
end;
$$;

revoke all on function public.create_transaction_with_balance(text,numeric,date,text,text,uuid) from public, anon;
grant execute on function public.create_transaction_with_balance(text,numeric,date,text,text,uuid) to authenticated;
revoke all on function public.update_transaction_with_balance(uuid,text,numeric,date,text,text,uuid,text) from public, anon;
grant execute on function public.update_transaction_with_balance(uuid,text,numeric,date,text,text,uuid,text) to authenticated;
revoke all on function public.delete_transaction_with_balance(uuid) from public, anon;
grant execute on function public.delete_transaction_with_balance(uuid) to authenticated;
