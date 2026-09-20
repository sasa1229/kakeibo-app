-- 立替（まとめて払って、相手の分をあとでもらう）
--
-- 取引の amount は「実際に払った全額」のまま。残高・カード請求は今までどおり全額で動く。
-- advance_amount は、その全額のうち相手の分。支出の集計では (amount - advance_amount) だけを自分の支出として数える。
-- 相手からもらったお金は advance_receipts に記録し、受け取り先の資産残高を増やす（収入にはしない）。

alter table public.transactions
  add column if not exists advance_amount integer not null default 0,
  add column if not exists advance_person text;

alter table public.transactions
  drop constraint if exists transactions_advance_amount_nonnegative;
alter table public.transactions
  add constraint transactions_advance_amount_nonnegative check (advance_amount >= 0);

create table if not exists public.advance_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete restrict,
  asset_id uuid references public.assets(id) on delete set null,
  amount integer not null check (amount > 0),
  received_on date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists advance_receipts_transaction_id_idx on public.advance_receipts (transaction_id);
create index if not exists advance_receipts_user_id_idx on public.advance_receipts (user_id);

alter table public.advance_receipts enable row level security;

drop policy if exists "users manage own advance_receipts" on public.advance_receipts;
create policy "users manage own advance_receipts" on public.advance_receipts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.advance_receipts from anon;

-- 相手の分は金額を超えられない／受け取り済みの額より小さくできない
create or replace function public.enforce_advance_rules()
returns trigger
language plpgsql set search_path = public
as $$
declare
  v_received numeric;
begin
  if coalesce(new.advance_amount, 0) = 0 then
    if tg_op = 'UPDATE' and coalesce(old.advance_amount, 0) > 0 then
      select coalesce(sum(amount), 0) into v_received from public.advance_receipts where transaction_id = new.id;
      if v_received > 0 then
        raise exception '受け取り済みの立替があります。先に「受け取りを取り消す」を行ってください';
      end if;
    end if;
    return new;
  end if;

  if new.advance_amount > new.amount then
    raise exception '相手の分（立替）が、払った金額を超えています';
  end if;
  if new.type not in ('expense', 'credit', 'deferred') then
    raise exception '立替は支出・クレカ・後払いの明細にだけ設定できます';
  end if;
  if tg_op = 'UPDATE' then
    select coalesce(sum(amount), 0) into v_received from public.advance_receipts where transaction_id = new.id;
    if new.advance_amount < v_received then
      raise exception '受け取り済みの金額（¥%）より小さくできません', v_received;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists transactions_enforce_advance on public.transactions;
create trigger transactions_enforce_advance
  before insert or update of amount, type, advance_amount on public.transactions
  for each row execute function public.enforce_advance_rules();

-- 受け取り済みの立替がある明細は、先に受け取りを取り消さないと消せない
create or replace function public.block_delete_with_receipts()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if exists (select 1 from public.advance_receipts where transaction_id = old.id) then
    raise exception '受け取り済みの立替があるため削除できません。先に立替の画面で「受け取りを取り消す」を行ってください';
  end if;
  return old;
end;
$$;

drop trigger if exists transactions_block_delete_with_receipts on public.transactions;
create trigger transactions_block_delete_with_receipts
  before delete on public.transactions
  for each row execute function public.block_delete_with_receipts();

-- 支出を、相手の分つきで1回で登録する（残高の増減は create_transaction_with_balance と同じ）
create or replace function public.create_transaction_with_advance(
  p_type text, p_amount numeric, p_date date, p_category text,
  p_memo text, p_asset_id uuid, p_advance_amount integer, p_advance_person text
)
returns uuid
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_type <> 'expense' then raise exception '立替は支出にだけ設定できます'; end if;
  if p_advance_amount is null or p_advance_amount <= 0 then raise exception '相手の分は1円以上にしてください'; end if;
  if p_advance_amount > p_amount then raise exception '相手の分（立替）が、払った金額を超えています'; end if;

  v_id := public.create_transaction_with_balance(p_type, p_amount, p_date, p_category, p_memo, p_asset_id);

  update public.transactions
  set advance_amount = p_advance_amount, advance_person = nullif(btrim(p_advance_person), '')
  where id = v_id and user_id = v_user_id;
  return v_id;
end;
$$;

-- 相手から（一部でも）もらった。受け取り先の資産残高が増える
create or replace function public.receive_advance(
  p_transaction_id uuid, p_asset_id uuid, p_amount integer, p_date date default null
)
returns uuid
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_tx record;
  v_received numeric;
  v_id uuid;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_asset_id is null then raise exception '受け取った口座・財布を選んでください'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '金額は1円以上にしてください'; end if;

  select * into v_tx from public.transactions
  where id = p_transaction_id and user_id = v_user_id for update;
  if not found then raise exception '対象の明細が見つかりません'; end if;
  if coalesce(v_tx.advance_amount, 0) <= 0 then raise exception 'この明細には立替がありません'; end if;

  select coalesce(sum(amount), 0) into v_received from public.advance_receipts where transaction_id = p_transaction_id;
  if p_amount > v_tx.advance_amount - v_received then
    raise exception 'まだもらっていない金額（¥%）を超えています', v_tx.advance_amount - v_received;
  end if;

  perform id from public.assets where id = p_asset_id and user_id = v_user_id for update;
  if not found then raise exception '指定された資産が見つかりません'; end if;

  update public.assets set balance = coalesce(balance, 0) + p_amount
  where id = p_asset_id and user_id = v_user_id;

  insert into public.advance_receipts (user_id, transaction_id, asset_id, amount, received_on)
  values (v_user_id, p_transaction_id, p_asset_id, p_amount, coalesce(p_date, (now() at time zone 'Asia/Tokyo')::date))
  returning id into v_id;
  return v_id;
end;
$$;

-- 受け取りを取り消す。受け取り先の残高が元に戻る
create or replace function public.undo_advance_receipt(p_receipt_id uuid)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_receipt record;
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;

  select * into v_receipt from public.advance_receipts
  where id = p_receipt_id and user_id = v_user_id for update;
  if not found then raise exception '対象の受け取り記録が見つかりません'; end if;

  if v_receipt.asset_id is not null then
    perform id from public.assets where id = v_receipt.asset_id and user_id = v_user_id for update;
    update public.assets set balance = coalesce(balance, 0) - v_receipt.amount
    where id = v_receipt.asset_id and user_id = v_user_id;
  end if;

  delete from public.advance_receipts where id = p_receipt_id and user_id = v_user_id;
end;
$$;

-- 相手の分の金額・相手の名前を変える（0円で立替をやめる）
create or replace function public.set_transaction_advance(
  p_transaction_id uuid, p_advance_amount integer, p_advance_person text
)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception '認証が必要です'; end if;
  if p_advance_amount is null or p_advance_amount < 0 then raise exception '相手の分は0円以上にしてください'; end if;

  perform id from public.transactions where id = p_transaction_id and user_id = v_user_id for update;
  if not found then raise exception '対象の明細が見つかりません'; end if;

  update public.transactions
  set advance_amount = p_advance_amount,
      advance_person = case when p_advance_amount = 0 then null else nullif(btrim(p_advance_person), '') end
  where id = p_transaction_id and user_id = v_user_id;
end;
$$;

revoke all on function public.create_transaction_with_advance(text, numeric, date, text, text, uuid, integer, text) from public, anon;
grant execute on function public.create_transaction_with_advance(text, numeric, date, text, text, uuid, integer, text) to authenticated;
revoke all on function public.receive_advance(uuid, uuid, integer, date) from public, anon;
grant execute on function public.receive_advance(uuid, uuid, integer, date) to authenticated;
revoke all on function public.undo_advance_receipt(uuid) from public, anon;
grant execute on function public.undo_advance_receipt(uuid) to authenticated;
revoke all on function public.set_transaction_advance(uuid, integer, text) from public, anon;
grant execute on function public.set_transaction_advance(uuid, integer, text) to authenticated;
