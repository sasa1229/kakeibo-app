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

  select count(*), coalesce(sum(amount), 0) into v_count, v_total
  from public.transactions
  where id = any(p_transaction_ids)
    and user_id = v_user_id
    and coalesce(is_paid, false) = false;

  if v_count <> cardinality(p_transaction_ids) then
    raise exception '対象明細が見つからないか、すでに支払い済みです';
  end if;
  if v_total <= 0 then raise exception '支払い金額が不正です'; end if;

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
  v_original_amount numeric;
  v_pay record;
  v_refs uuid[];
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;

  select amount into v_original_amount
  from public.transactions
  where id = p_transaction_id and user_id = v_user_id
  for update;
  if v_original_amount is null then raise exception '対象明細が見つかりません'; end if;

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
      update public.assets set balance = coalesce(balance, 0) + v_original_amount
      where id = v_pay.asset_id and user_id = v_user_id;
      v_refs := array_remove(v_pay.payment_ref_ids, p_transaction_id);
      update public.transactions
      set payment_ref_ids = v_refs,
          amount = amount - v_original_amount,
          memo = regexp_replace(memo, '（[0-9]+件）', '（' || cardinality(v_refs) || '件）')
      where id = v_pay.id and user_id = v_user_id;
    end if;
  end loop;

  update public.transactions set is_paid = false
  where id = p_transaction_id and user_id = v_user_id;
end;
$$;

revoke all on function public.process_card_payment(uuid, uuid[], date) from public;
revoke all on function public.process_card_payment(uuid, uuid[], date) from anon;
grant execute on function public.process_card_payment(uuid, uuid[], date) to authenticated;
revoke all on function public.undo_card_payment(uuid) from public;
revoke all on function public.undo_card_payment(uuid) from anon;
grant execute on function public.undo_card_payment(uuid) to authenticated;
