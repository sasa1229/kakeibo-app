begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(1);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'advance-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.profiles (id, email, display_name)
values ('00000000-0000-4000-8000-000000000003', 'advance-test@example.invalid', '立替テスト')
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
set local role authenticated;

-- 立替の一連の流れ（登録・一部受け取り・超過の拒否・削除ブロック・取り消し・カード払い）を1つずつ検証する。
-- 途中で失敗すると assert が例外を出し、このテストが失敗になる。
select lives_ok($body$
do $$
declare
  uid uuid := auth.uid();
  a1 uuid := gen_random_uuid();
  a2 uuid := gen_random_uuid();
  tx uuid; card_tx uuid; r1 uuid; r2 uuid;
  bal numeric;
begin
  assert uid is not null, 'uid is null';
  insert into public.assets (id, user_id, name, type, balance)
  values (a1, uid, 'zz財布', 'cash', 10000), (a2, uid, 'zz銀行', 'bank', 0);

  -- 1. 全額4,000円・相手の分2,000円を1回で登録：残高は全額ぶん減る
  tx := public.create_transaction_with_advance('expense', 4000, current_date, '食費', 'zzテスト', a1, 2000, '彼氏');
  select balance into bal from public.assets where id = a1;
  assert bal = 6000, '1: 登録後の残高 ' || bal;
  assert (select advance_amount from public.transactions where id = tx) = 2000, '1: advance_amount';
  assert (select advance_person from public.transactions where id = tx) = '彼氏', '1: advance_person';

  -- 2. 一部（500円）だけ受け取る：受け取り先の残高が増える
  r1 := public.receive_advance(tx, a2, 500);
  select balance into bal from public.assets where id = a2;
  assert bal = 500, '2: 受け取り後の残高 ' || bal;

  -- 3. 残り（1,500円）を超えて受け取れない
  begin
    perform public.receive_advance(tx, a2, 1600);
    raise exception 'NOT_REACHED_3';
  exception when others then
    assert sqlerrm like 'まだもらっていない%', '3: ' || sqlerrm;
  end;

  -- 4. 残りを受け取る
  r2 := public.receive_advance(tx, a2, 1500);
  select balance into bal from public.assets where id = a2;
  assert bal = 2000, '4: 全額受け取り後の残高 ' || bal;

  -- 5. 受け取り済みの明細は削除できない
  begin
    perform public.delete_transaction_with_balance(tx);
    raise exception 'NOT_REACHED_5';
  exception when others then
    assert sqlerrm like '受け取り済みの立替があるため削除できません%', '5: ' || sqlerrm;
  end;

  -- 6. 受け取り済みの額より小さい相手の分には変えられない
  begin
    perform public.set_transaction_advance(tx, 1000, '彼氏');
    raise exception 'NOT_REACHED_6';
  exception when others then
    assert sqlerrm like '受け取り済みの金額%', '6: ' || sqlerrm;
  end;

  -- 7. 明細の金額を、相手の分より小さくは編集できない
  begin
    perform public.update_transaction_with_balance(tx, 'expense', 1500, current_date, '食費', 'zzテスト', a1, null);
    raise exception 'NOT_REACHED_7';
  exception when others then
    assert sqlerrm like '相手の分（立替）が、払った金額を超えています%', '7: ' || sqlerrm;
  end;

  -- 8. 受け取りを取り消すと残高が戻る
  perform public.undo_advance_receipt(r1);
  select balance into bal from public.assets where id = a2;
  assert bal = 1500, '8: 取り消し後の残高 ' || bal;
  perform public.undo_advance_receipt(r2);
  select balance into bal from public.assets where id = a2;
  assert bal = 0, '8b: 全取り消し後の残高 ' || bal;

  -- 9. 受け取りがなければ削除でき、支払った全額が戻る
  perform public.delete_transaction_with_balance(tx);
  select balance into bal from public.assets where id = a1;
  assert bal = 10000, '9: 削除後の残高 ' || bal;

  -- 10. 相手の分が払った金額を超える登録はできない
  begin
    perform public.create_transaction_with_advance('expense', 1000, current_date, '食費', 'zz', a1, 1500, null);
    raise exception 'NOT_REACHED_10';
  exception when others then
    assert sqlerrm like '相手の分（立替）が、払った金額を超えています%', '10: ' || sqlerrm;
  end;

  -- 11. クレカ払いの明細にも相手の分を設定できる（請求額は全額のまま）
  insert into public.transactions (user_id, type, amount, category, memo, date, is_credit, credit_card, billing_month, is_paid, advance_amount, advance_person)
  values (uid, 'credit', 3000, '交際費', 'zzカード', current_date, true, 'zzカード', '2099-01', false, 1000, '友達')
  returning id into card_tx;
  assert (select amount from public.transactions where id = card_tx) = 3000, '11: 請求額は全額';

  -- 12. 収入の明細には立替を設定できない
  begin
    insert into public.transactions (user_id, type, amount, category, date, advance_amount)
    values (uid, 'income', 3000, '給料', current_date, 100);
    raise exception 'NOT_REACHED_12';
  exception when others then
    assert sqlerrm like '立替は支出・クレカ・後払いの明細にだけ%', '12: ' || sqlerrm;
  end;

  -- 13. 相手の分を0円にすると立替をやめられる
  perform public.set_transaction_advance(card_tx, 0, null);
  assert (select advance_amount from public.transactions where id = card_tx) = 0, '13: 立替をやめる';

end $$;
$body$, '立替の登録・受け取り・取り消し・削除ブロックが正しく動く');

select * from finish();
rollback;
