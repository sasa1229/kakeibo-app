-- 貯金の引き出し（貯金からお金を出す）
--
--  'return': 貯金のある口座から、選んだ口座・財布へお金を戻す。
--            金額をマイナスにした「貯金」の取引として記録する（貯金額が減る）。
--            残高: 貯金のある口座 −金額 / 戻し先 ＋金額。取引の削除（delete_transaction_with_balance）でそのまま元に戻る。
--  'spend' : 貯金から直接使った。貯金のある口座から出る通常の「支出」に、貯金目標（goal_id）を紐づけて記録する。
--            残高: 貯金のある口座 −金額。貯金額は、目標に紐づいた支出の分だけ減る。
create or replace function public.create_goal_withdrawal(
  p_goal_id uuid,
  p_amount numeric,
  p_date date,
  p_savings_asset_id uuid,
  p_mode text,
  p_return_asset_id uuid default null,
  p_category text default null,
  p_memo text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_goal public.goals%rowtype;
  v_id uuid;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '金額は1以上にしてください'; end if;
  if p_mode not in ('return', 'spend') then raise exception '出し方が正しくありません'; end if;
  if p_savings_asset_id is null then raise exception '貯金がある口座を選んでください'; end if;
  if p_mode = 'return' then
    if p_return_asset_id is null then raise exception '戻す口座・財布を選んでください'; end if;
    if p_return_asset_id = p_savings_asset_id then raise exception '貯金がある口座と、戻す口座は別にしてください'; end if;
  else
    if nullif(btrim(p_category), '') is null then raise exception '使ったもののカテゴリを選んでください'; end if;
  end if;

  select * into v_goal from public.goals where id = p_goal_id and user_id = v_user_id for update;
  if not found then raise exception '貯金目標が見つかりません'; end if;

  perform id from public.assets
  where id in (p_savings_asset_id, p_return_asset_id) and user_id = v_user_id
  order by id for update;
  if not exists (select 1 from public.assets where id = p_savings_asset_id and user_id = v_user_id) then
    raise exception '貯金がある口座が見つかりません';
  end if;
  if p_mode = 'return' and not exists (select 1 from public.assets where id = p_return_asset_id and user_id = v_user_id) then
    raise exception '戻す口座が見つかりません';
  end if;

  update public.assets set balance = coalesce(balance, 0) - p_amount
  where id = p_savings_asset_id and user_id = v_user_id;

  if p_mode = 'return' then
    update public.assets set balance = coalesce(balance, 0) + p_amount
    where id = p_return_asset_id and user_id = v_user_id;

    insert into public.transactions (
      user_id, type, amount, date, category, memo, asset_id, source_asset_id, goal_id, saving_mode
    ) values (
      v_user_id, 'saving', -p_amount, p_date, v_goal.label, nullif(btrim(p_memo), ''),
      p_savings_asset_id, p_return_asset_id, p_goal_id, 'transfer'
    ) returning id into v_id;
  else
    insert into public.transactions (
      user_id, type, amount, date, category, memo, asset_id, goal_id
    ) values (
      v_user_id, 'expense', p_amount, p_date, btrim(p_category), nullif(btrim(p_memo), ''),
      p_savings_asset_id, p_goal_id
    ) returning id into v_id;
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_goal_withdrawal(uuid, numeric, date, uuid, text, uuid, text, text) from public, anon;
grant execute on function public.create_goal_withdrawal(uuid, numeric, date, uuid, text, uuid, text, text) to authenticated;
