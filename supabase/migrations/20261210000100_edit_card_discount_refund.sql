-- クレカ・後払いの「減額・返金」（マイナス金額）の明細も、編集画面からそのまま編集できるようにする。
-- 通常収支（income / expense / saving 等）はこれまでどおり 1円以上のみ許可し、
-- クレカ・後払い（credit / deferred）だけ 0円以外のマイナス金額も許可する。
create or replace function public.update_transaction_with_balance(
  p_transaction_id uuid, p_type text, p_amount numeric, p_date date,
  p_category text, p_memo text, p_asset_id uuid, p_receipt_url text,
  p_credit_card text default null, p_billing_month text default null
)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_old record;
  v_old_delta numeric := 0;
  v_new_delta numeric := 0;
  v_credit_card text := nullif(btrim(coalesce(p_credit_card, '')), '');
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_type in ('credit', 'deferred') then
    if p_amount is null or p_amount = 0 then raise exception '金額は1以上にしてください'; end if;
  else
    if p_amount is null or p_amount <= 0 then raise exception '金額は1以上にしてください'; end if;
  end if;
  if p_type in ('credit', 'deferred') and v_credit_card is null then
    raise exception 'カード・後払いサービスを選択してください';
  end if;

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
    credit_card = case when p_type in ('credit', 'deferred') then v_credit_card else null end,
    is_credit = (p_type = 'credit'),
    billing_month = case when p_type in ('credit', 'deferred') then nullif(btrim(coalesce(p_billing_month, '')), '') else null end,
    is_paid = case when p_type in ('credit', 'deferred') then false else is_paid end,
    updated_at = now()
  where id = p_transaction_id and user_id = v_user_id;
end;
$$;

revoke all on function public.update_transaction_with_balance(uuid,text,numeric,date,text,text,uuid,text,text,text) from public, anon;
grant execute on function public.update_transaction_with_balance(uuid,text,numeric,date,text,text,uuid,text,text,text) to authenticated;
