-- 受け取り済みの立替がある明細を、1回の操作で削除できるようにする。
-- 受け取り記録を取り消して（受け取り先の残高を元に戻し）から、明細を削除する。
-- 受け取りがない明細は、今までの delete_transaction_with_balance とまったく同じ動き。
-- 直接の削除（delete_transaction_with_balance）は、受け取り済みだと引き続きブロックされる。
create or replace function public.delete_transaction_with_advance(p_transaction_id uuid)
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

  perform public.delete_transaction_with_balance(p_transaction_id);
end;
$$;

revoke all on function public.delete_transaction_with_advance(uuid) from public, anon;
grant execute on function public.delete_transaction_with_advance(uuid) to authenticated;
