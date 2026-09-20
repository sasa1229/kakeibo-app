begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(1);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000004',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'goal-withdrawal-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.profiles (id, email, display_name)
values ('00000000-0000-4000-8000-000000000004', 'goal-withdrawal-test@example.invalid', '貯金引き出しテスト')
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', true);
set local role authenticated;

-- 口座に戻す／貯金から直接使った／削除で元に戻る／入力チェックを1つずつ検証する。
select lives_ok($body$
do $$
declare
  uid uuid := auth.uid();
  savings uuid := gen_random_uuid();
  wallet uuid := gen_random_uuid();
  goal uuid := gen_random_uuid();
  dep uuid; wd uuid; sp uuid;
  bal numeric;
begin
  insert into public.assets (id, user_id, name, type, balance) values (savings, uid, 'zz貯金口座', 'bank', 0), (wallet, uid, 'zz財布', 'cash', 1000);
  insert into public.goals (id, user_id, label, target_amount, keyword, is_event) values (goal, uid, 'zz旅行', 100000, 'zz旅行', false);

  -- 準備：財布から貯金口座へ 30,000円（財布は足りないが残高はマイナスを許す）
  dep := public.create_goal_saving(goal, 30000, current_date, savings, 'direct', null, 'zz入金');
  assert (select balance from public.assets where id = savings) = 30000, '0: 入金後の貯金口座';

  -- 1. 口座に戻す：貯金口座 −10,000 / 財布 ＋10,000、貯金の取引はマイナス金額
  wd := public.create_goal_withdrawal(goal, 10000, current_date, savings, 'return', wallet, null, 'zz戻し');
  assert (select balance from public.assets where id = savings) = 20000, '1: 貯金口座 ' || (select balance from public.assets where id = savings);
  assert (select balance from public.assets where id = wallet) = 11000, '1: 財布 ' || (select balance from public.assets where id = wallet);
  assert (select amount from public.transactions where id = wd) = -10000, '1: マイナス金額';
  assert (select type from public.transactions where id = wd) = 'saving', '1: 種別';
  assert (select coalesce(sum(amount), 0) from public.transactions where goal_id = goal and type = 'saving') = 20000, '1: 目標の貯金額（入金−引き出し）';

  -- 2. 直接使った：貯金口座だけ −5,000、目標に紐づいた支出として記録
  sp := public.create_goal_withdrawal(goal, 5000, current_date, savings, 'spend', null, '交際費', 'zz使った');
  assert (select balance from public.assets where id = savings) = 15000, '2: 貯金口座';
  assert (select balance from public.assets where id = wallet) = 11000, '2: 財布は変わらない';
  assert (select type || '/' || goal_id::text || '/' || category from public.transactions where id = sp) = 'expense/' || goal::text || '/交際費', '2: 支出の内容';

  -- 3. 削除すると、どちらも元に戻る
  perform public.delete_transaction_with_balance(wd);
  assert (select balance from public.assets where id = savings) = 25000, '3: 戻しを削除した後の貯金口座 ' || (select balance from public.assets where id = savings);
  assert (select balance from public.assets where id = wallet) = 1000, '3: 戻しを削除した後の財布 ' || (select balance from public.assets where id = wallet);
  perform public.delete_transaction_with_balance(sp);
  assert (select balance from public.assets where id = savings) = 30000, '3: 支出を削除した後の貯金口座';

  -- 4. 入力チェック
  begin perform public.create_goal_withdrawal(goal, 100, current_date, savings, 'return', savings, null, null); raise exception 'NOT_REACHED_4a';
  exception when others then assert sqlerrm like '貯金がある口座と、戻す口座は別に%', '4a: ' || sqlerrm; end;
  begin perform public.create_goal_withdrawal(goal, 100, current_date, savings, 'return', null, null, null); raise exception 'NOT_REACHED_4b';
  exception when others then assert sqlerrm like '戻す口座・財布を選んで%', '4b: ' || sqlerrm; end;
  begin perform public.create_goal_withdrawal(goal, 100, current_date, savings, 'spend', null, '', null); raise exception 'NOT_REACHED_4c';
  exception when others then assert sqlerrm like '使ったもののカテゴリを選んで%', '4c: ' || sqlerrm; end;
  begin perform public.create_goal_withdrawal(goal, 0, current_date, savings, 'spend', null, '食費', null); raise exception 'NOT_REACHED_4d';
  exception when others then assert sqlerrm like '金額は1以上%', '4d: ' || sqlerrm; end;
  begin perform public.create_goal_withdrawal(gen_random_uuid(), 100, current_date, savings, 'spend', null, '食費', null); raise exception 'NOT_REACHED_4e';
  exception when others then assert sqlerrm like '貯金目標が見つかりません%', '4e: ' || sqlerrm; end;

end $$;
$body$, '貯金の引き出し（口座に戻す・直接使った）が正しく動く');

select * from finish();
rollback;
