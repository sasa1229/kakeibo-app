alter table public.transactions
  add column if not exists goal_id uuid references public.goals(id) on delete set null,
  add column if not exists source_asset_id uuid references public.assets(id) on delete set null,
  add column if not exists saving_mode text;

alter table public.transactions
  drop constraint if exists transactions_saving_mode_check;

alter table public.transactions
  add constraint transactions_saving_mode_check
  check (saving_mode is null or saving_mode in ('transfer', 'direct'));

create index if not exists transactions_goal_id_idx
  on public.transactions (goal_id)
  where goal_id is not null;

create or replace function public.create_goal_saving(
  p_goal_id uuid,
  p_amount numeric,
  p_date date,
  p_destination_asset_id uuid,
  p_mode text,
  p_source_asset_id uuid default null,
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
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception '認証が必要です';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception '金額は1以上にしてください';
  end if;
  if p_mode not in ('transfer', 'direct') then
    raise exception '貯金方法が正しくありません';
  end if;
  if p_destination_asset_id is null then
    raise exception '貯金先口座を選んでください';
  end if;
  if p_mode = 'transfer' and p_source_asset_id is null then
    raise exception 'お金を出す口座を選んでください';
  end if;
  if p_source_asset_id is not null and p_source_asset_id = p_destination_asset_id then
    raise exception '出す口座と貯金先口座は別にしてください';
  end if;

  select * into v_goal
  from public.goals
  where id = p_goal_id and user_id = v_user_id
  for update;
  if not found then
    raise exception '貯金目標が見つかりません';
  end if;

  perform id
  from public.assets
  where id in (p_destination_asset_id, p_source_asset_id)
    and user_id = v_user_id
  order by id
  for update;

  if not exists (
    select 1 from public.assets
    where id = p_destination_asset_id and user_id = v_user_id
  ) then
    raise exception '貯金先口座が見つかりません';
  end if;
  if p_mode = 'transfer' and not exists (
    select 1 from public.assets
    where id = p_source_asset_id and user_id = v_user_id
  ) then
    raise exception 'お金を出す口座が見つかりません';
  end if;

  if p_mode = 'transfer' then
    update public.assets
    set balance = coalesce(balance, 0) - p_amount
    where id = p_source_asset_id and user_id = v_user_id;
  end if;

  update public.assets
  set balance = coalesce(balance, 0) + p_amount
  where id = p_destination_asset_id and user_id = v_user_id;

  insert into public.transactions (
    user_id, type, amount, date, category, memo, asset_id,
    source_asset_id, goal_id, saving_mode
  )
  values (
    v_user_id, 'saving', p_amount, p_date, v_goal.label,
    nullif(trim(p_memo), ''), p_destination_asset_id,
    case when p_mode = 'transfer' then p_source_asset_id else null end,
    p_goal_id, p_mode
  )
  returning id into v_transaction_id;

  return v_transaction_id;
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

revoke all on function public.create_goal_saving(uuid,numeric,date,uuid,text,uuid,text) from public, anon;
grant execute on function public.create_goal_saving(uuid,numeric,date,uuid,text,uuid,text) to authenticated;

