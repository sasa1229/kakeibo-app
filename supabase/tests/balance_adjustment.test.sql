begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(1);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000007',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'balance-adjust-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.profiles (id, email, display_name)
values ('00000000-0000-4000-8000-000000000007', 'balance-adjust-test@example.invalid', '残高調整テスト')
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000007', true);
set local role authenticated;

select lives_ok($body$
do $$
declare
  uid uuid := auth.uid();
  wallet uuid := gen_random_uuid();
  diff integer;
  tx uuid;
begin
  insert into public.assets (id, user_id, name, type, balance) values (wallet, uid, 'zz財布', 'cash', 12000);

  -- 1. 実際が少ない：差額 −1,500 が調整の明細になり、残高は実際の額になる
  diff := public.adjust_asset_balance(wallet, 10500, current_date);
  assert diff = -1500, '1: 差額 ' || diff;
  assert (select balance from public.assets where id = wallet) = 10500, '1: 残高';
  select id into tx from public.transactions where asset_id = wallet and type = 'adjustment';
  assert (select amount from public.transactions where id = tx) = -1500, '1: 明細は−1500';

  -- 2. 削除すると元に戻る
  perform public.delete_transaction_with_balance(tx);
  assert (select balance from public.assets where id = wallet) = 12000, '2: 削除後の残高 ' || (select balance from public.assets where id = wallet);

  -- 3. 実際が多い：差額 ＋2,000
  diff := public.adjust_asset_balance(wallet, 14000, current_date);
  assert diff = 2000, '3: 差額';
  assert (select balance from public.assets where id = wallet) = 14000, '3: 残高';

  -- 4. 差がなければ何も記録しない
  diff := public.adjust_asset_balance(wallet, 14000, current_date);
  assert diff = 0, '4: 差額0';
  assert (select count(*) from public.transactions where asset_id = wallet and type = 'adjustment') = 1, '4: 明細は増えない';

  -- 5. 入力チェック
  begin perform public.adjust_asset_balance(wallet, -1, current_date); raise exception 'NOT_REACHED_5';
  exception when others then assert sqlerrm like '実際の残高は%', '5: ' || sqlerrm; end;
end $$;
$body$, '残高調整の作成・削除・入力チェック');

select * from finish();
rollback;
