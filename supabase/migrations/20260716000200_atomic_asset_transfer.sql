create or replace function public.transfer_between_assets(
  p_from_asset_id uuid,
  p_to_asset_id uuid,
  p_amount numeric,
  p_date date,
  p_memo text default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_from_name text;
  v_to_name text;
  v_memo text;
begin
  if v_user_id is null then
    raise exception '認証が必要です';
  end if;

  if p_from_asset_id is null or p_to_asset_id is null or p_from_asset_id = p_to_asset_id then
    raise exception '振替元と振替先を正しく指定してください';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception '振替金額は1以上にしてください';
  end if;

  -- 常にID順でロックし、同時振替時のデッドロックを避ける。
  perform id
  from public.assets
  where id in (p_from_asset_id, p_to_asset_id)
    and user_id = v_user_id
  order by id
  for update;

  select name into v_from_name
  from public.assets
  where id = p_from_asset_id and user_id = v_user_id;

  select name into v_to_name
  from public.assets
  where id = p_to_asset_id and user_id = v_user_id;

  if v_from_name is null or v_to_name is null then
    raise exception '指定された資産が見つかりません';
  end if;

  update public.assets
  set balance = coalesce(balance, 0) - p_amount
  where id = p_from_asset_id and user_id = v_user_id;

  update public.assets
  set balance = coalesce(balance, 0) + p_amount
  where id = p_to_asset_id and user_id = v_user_id;

  v_memo := coalesce(nullif(btrim(p_memo), ''), v_from_name || '→' || v_to_name);

  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id)
  values
    (v_user_id, 'transfer_out', p_amount, p_date, '振替', v_memo, p_from_asset_id),
    (v_user_id, 'transfer_in',  p_amount, p_date, '振替', v_memo, p_to_asset_id);
end;
$$;

revoke all on function public.transfer_between_assets(uuid, uuid, numeric, date, text) from public;
revoke all on function public.transfer_between_assets(uuid, uuid, numeric, date, text) from anon;
grant execute on function public.transfer_between_assets(uuid, uuid, numeric, date, text) to authenticated;
