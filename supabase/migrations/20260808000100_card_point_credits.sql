create or replace function public.create_card_point_credit(
  p_amount numeric,
  p_date date,
  p_credit_card text,
  p_billing_month text,
  p_asset_id uuid,
  p_memo text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'ポイントは1円以上にしてください'; end if;
  if nullif(trim(p_credit_card), '') is null then raise exception 'クレジットカードを選択してください'; end if;
  if p_billing_month !~ '^[0-9]{4}-[0-9]{2}$' then raise exception '請求月が不正です'; end if;
  if p_asset_id is null then raise exception '引き落とし先を指定してください'; end if;

  perform id from public.assets where id = p_asset_id and user_id = v_user_id;
  if not found then raise exception '引き落とし先が見つかりません'; end if;

  insert into public.transactions
    (user_id, type, amount, date, category, memo, credit_card, billing_month, asset_id, is_paid, is_credit)
  values
    (v_user_id, 'card_credit', p_amount, p_date, 'ポイント充当',
     coalesce(nullif(trim(p_memo), ''), 'ポイント充当'), trim(p_credit_card),
     trim(p_billing_month), p_asset_id, false, false)
  returning id into v_id;

  return v_id;
end;
$$;
create or replace function public.process_card_payment(
  p_asset_id uuid,
  p_transaction_ids uuid[],
  p_date date
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_asset_name text;
  v_total numeric;
  v_count integer;
  v_purchase_count integer;
  v_memo text;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_asset_id is null then raise exception '引き落とし先を指定してください'; end if;
  if p_transaction_ids is null or cardinality(p_transaction_ids) = 0 then
    raise exception '支払い対象を指定してください';
  end if;

  select name into v_asset_name
  from public.assets
  where id = p_asset_id and user_id = v_user_id
  for update;
  if v_asset_name is null then raise exception '引き落とし先が見つかりません'; end if;

  perform id from public.transactions
  where id = any(p_transaction_ids) and user_id = v_user_id
  order by id for update;

  select
    count(*),
    count(*) filter (where type in ('credit', 'deferred')),
    coalesce(sum(case when type = 'card_credit' then -amount else amount end), 0)
  into v_count, v_purchase_count, v_total
  from public.transactions
  where id = any(p_transaction_ids)
    and user_id = v_user_id
    and coalesce(is_paid, false) = false
    and type in ('credit', 'deferred', 'card_credit');

  if v_count <> cardinality(p_transaction_ids) then
    raise exception '対象明細が見つからないか、すでに支払い済みです';
  end if;
  if v_purchase_count = 0 then raise exception 'ポイント充当だけでは支払いにできません'; end if;
  if v_total < 0 then raise exception 'ポイント充当額がカード利用額を超えています'; end if;

  update public.assets
  set balance = coalesce(balance, 0) - v_total
  where id = p_asset_id and user_id = v_user_id;

  v_memo := v_asset_name || 'から¥' || trim(to_char(v_total, 'FM999G999G999G990')) || '引き落とし';
  if v_count > 1 then v_memo := v_memo || '（' || v_count || '件）'; end if;

  insert into public.transactions
    (user_id, type, amount, date, category, memo, asset_id, payment_ref_ids, is_paid)
  values
    (v_user_id, 'payment', v_total, p_date, 'クレカ支払い', v_memo, p_asset_id, p_transaction_ids, true);

  update public.transactions set is_paid = true
  where id = any(p_transaction_ids) and user_id = v_user_id;
end;
$$;
create or replace function public.undo_card_payment(p_transaction_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_original_delta numeric;
  v_pay record;
  v_refs uuid[];
  v_new_amount numeric;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;

  select case when type = 'card_credit' then -amount else amount end
  into v_original_delta
  from public.transactions
  where id = p_transaction_id and user_id = v_user_id
  for update;
  if v_original_delta is null then raise exception '対象明細が見つかりません'; end if;

  for v_pay in
    select * from public.transactions
    where user_id = v_user_id and type = 'payment'
      and payment_ref_ids @> array[p_transaction_id]::uuid[]
    order by id for update
  loop
    if v_pay.asset_id is null then raise exception '引き落とし資産が見つかりません'; end if;
    perform id from public.assets
    where id = v_pay.asset_id and user_id = v_user_id for update;
    if not found then raise exception '引き落とし資産が見つかりません'; end if;

    if cardinality(v_pay.payment_ref_ids) <= 1 then
      update public.assets set balance = coalesce(balance, 0) + v_pay.amount
      where id = v_pay.asset_id and user_id = v_user_id;
      delete from public.transactions where id = v_pay.id and user_id = v_user_id;
    else
      v_new_amount := v_pay.amount - v_original_delta;
      if v_new_amount < 0 then
        raise exception '先にポイント充当の支払い済みを取り消してください';
      end if;
      update public.assets set balance = coalesce(balance, 0) + v_original_delta
      where id = v_pay.asset_id and user_id = v_user_id;
      v_refs := array_remove(v_pay.payment_ref_ids, p_transaction_id);
      update public.transactions
      set payment_ref_ids = v_refs,
          amount = v_new_amount,
          memo = regexp_replace(memo, '（[0-9]+件）', '（' || cardinality(v_refs) || '件）')
      where id = v_pay.id and user_id = v_user_id;
    end if;
  end loop;

  update public.transactions set is_paid = false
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

  if v_tx.type in ('credit', 'deferred', 'card_credit') and coalesce(v_tx.is_paid, false) then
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
end;
$$;
revoke all on function public.create_card_point_credit(numeric,date,text,text,uuid,text) from public, anon;
grant execute on function public.create_card_point_credit(numeric,date,text,text,uuid,text) to authenticated;
revoke all on function public.process_card_payment(uuid,uuid[],date) from public, anon;
grant execute on function public.process_card_payment(uuid,uuid[],date) to authenticated;
revoke all on function public.undo_card_payment(uuid) from public, anon;
grant execute on function public.undo_card_payment(uuid) to authenticated;
