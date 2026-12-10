begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(57);

create temporary table test_money_context (
  user_id uuid not null,
  asset_a uuid not null,
  asset_b uuid not null,
  goal_id uuid,
  normal_tx uuid,
  card_tx_a uuid,
  card_tx_b uuid
) on commit drop;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'money-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.profiles (id, email, display_name)
values ('00000000-0000-4000-8000-000000000001', 'money-test@example.invalid', '自動テスト')
on conflict (id) do nothing;

insert into test_money_context (user_id, asset_a, asset_b)
select id, gen_random_uuid(), gen_random_uuid()
from auth.users
order by created_at
limit 1;

grant select on test_money_context to authenticated;

select ok(exists(select 1 from test_money_context), 'テスト用の認証ユーザーが存在する');

insert into public.assets (id, user_id, name, type, balance)
select asset_a, user_id, '自動テスト財布', 'cash', 1000 from test_money_context
union all
select asset_b, user_id, '自動テスト銀行', 'bank', 500 from test_money_context;

with inserted as (
  insert into public.goals (user_id, label, target_amount, keyword, is_event)
  select user_id, '自動テスト貯金', 10000, '自動テスト貯金', false
  from test_money_context
  returning id
)
update test_money_context set goal_id = inserted.id from inserted;

select set_config('request.jwt.claim.sub', user_id::text, true)
from test_money_context;
set local role authenticated;

select lives_ok(
  format(
    'select public.create_transaction_with_balance(%L, %s, %L, %L, %L, %L)',
    'expense', 150, current_date, '食費', '自動テスト',
    (select asset_a from test_money_context)
  ),
  '支出を追加できる'
);

reset role;
update test_money_context
set normal_tx = (
  select id from public.transactions
  where user_id = test_money_context.user_id and memo = '自動テスト'
  order by created_at desc limit 1
);
set local role authenticated;

select is((select balance from public.assets where id = (select asset_a from test_money_context)), 850::numeric, '支出追加で残高が減る');
select is((select count(*) from public.transactions where id = (select normal_tx from test_money_context)), 1::bigint, '支出明細が1件作成される');

select lives_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null)',
    (select normal_tx from test_money_context), 'expense', 100, current_date,
    '食費', '自動テスト', (select asset_a from test_money_context)
  ),
  '支出金額を編集できる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 900::numeric, '金額編集では差額だけ戻る');

select lives_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null)',
    (select normal_tx from test_money_context), 'expense', 100, current_date,
    '食費', '自動テスト', (select asset_b from test_money_context)
  ),
  '支出先の資産を変更できる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '旧資産の残高が元に戻る');
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 400::numeric, '新資産から支出額が減る');

select lives_ok(
  format('select public.delete_transaction_with_balance(%L)', (select normal_tx from test_money_context)),
  '支出を削除できる'
);
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 500::numeric, '支出削除で残高が元に戻る');

select lives_ok(
  format(
    'select public.transfer_between_assets(%L, %L, %s, %L, %L)',
    (select asset_a from test_money_context), (select asset_b from test_money_context),
    200, current_date, '自動テスト振替'
  ),
  '資産間で振替できる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 800::numeric, '振替元の残高が減る');
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 700::numeric, '振替先の残高が増える');
select is((select count(*) from public.transactions where memo = '自動テスト振替'), 2::bigint, '振替明細が対で作成される');

select lives_ok(
  format(
    'select public.delete_transaction_with_balance(%L)',
    (select id from public.transactions where memo = '自動テスト振替' and type = 'transfer_out' limit 1)
  ),
  '振替明細を削除できる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '振替削除で振替元が戻る');
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 500::numeric, '振替削除で振替先が戻る');
select is((select count(*) from public.transactions where memo = '自動テスト振替'), 0::bigint, '振替明細が対で削除される');

reset role;
with inserted as (
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_paid)
  select user_id, 'credit', 300, current_date, 'カード', '自動テストカードA', asset_a, false from test_money_context
  returning id, memo
)
update test_money_context set card_tx_a = inserted.id from inserted where inserted.memo = '自動テストカードA';
with inserted as (
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_paid)
  select user_id, 'deferred', 200, current_date, '後払い', '自動テストカードB', asset_a, false from test_money_context
  returning id, memo
)
update test_money_context set card_tx_b = inserted.id from inserted where inserted.memo = '自動テストカードB';
set local role authenticated;

select lives_ok(
  format(
    'select public.process_card_payment(%L, array[%L,%L]::uuid[], %L)',
    (select asset_a from test_money_context), (select card_tx_a from test_money_context),
    (select card_tx_b from test_money_context), current_date
  ),
  'クレカ・後払いをまとめて支払える'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 500::numeric, 'カード支払い合計が残高から減る');
select is((select count(*) from public.transactions where id in ((select card_tx_a from test_money_context), (select card_tx_b from test_money_context)) and is_paid), 2::bigint, '対象明細が支払い済みになる');
select is((select amount from public.transactions where type = 'payment' and payment_ref_ids @> array[(select card_tx_a from test_money_context)]), 500, '支払い履歴に合計額が記録される');

select lives_ok(format('select public.undo_card_payment(%L)', (select card_tx_a from test_money_context)), 'カード支払いの一部を取り消せる');
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 800::numeric, '一部取消で該当額が戻る');
select isnt((select is_paid from public.transactions where id = (select card_tx_a from test_money_context)), true, '取り消した明細が未払いに戻る');
select is((select amount from public.transactions where type = 'payment' and payment_ref_ids @> array[(select card_tx_b from test_money_context)]), 200, '残りの支払い履歴が正しい');

select lives_ok(format('select public.undo_card_payment(%L)', (select card_tx_b from test_money_context)), '残りのカード支払いを取り消せる');
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '全取消で残高が元に戻る');
select is((select count(*) from public.transactions where type = 'payment' and memo like '自動テスト財布から%'), 0::bigint, '不要になった支払い履歴が削除される');

-- クレカ・後払いの「減額・返金」（マイナス金額）の編集と一括精算
select lives_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null, %L, %L)',
    (select card_tx_b from test_money_context), 'credit', -150, current_date,
    'ポイント利用', '減額テスト', (select asset_a from test_money_context),
    'テストカード', to_char(current_date, 'YYYY-MM')
  ),
  '未払いのクレカ明細を減額・返金（マイナス金額）へ編集できる'
);
select is((select amount from public.transactions where id = (select card_tx_b from test_money_context)), -150, '減額・返金の金額がマイナスで保存される');

select lives_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null, %L, %L)',
    (select card_tx_b from test_money_context), 'credit', -120, current_date,
    'ファッション', '返品返金テスト', (select asset_a from test_money_context),
    'テストカード', to_char(current_date, 'YYYY-MM')
  ),
  '減額・返金の金額とカテゴリを再編集できる'
);
select is((select category from public.transactions where id = (select card_tx_b from test_money_context)), 'ファッション', '返金明細のカテゴリが更新される');

select lives_ok(
  format(
    'select public.process_card_payment(%L, array[%L,%L]::uuid[], %L)',
    (select asset_a from test_money_context), (select card_tx_a from test_money_context),
    (select card_tx_b from test_money_context), current_date
  ),
  '通常利用と減額・返金をまとめて支払える'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 820::numeric, '減額・返金分が差し引かれた金額だけ残高から減る');

select throws_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null, %L, %L)',
    (select card_tx_b from test_money_context), 'credit', -100, current_date,
    'ファッション', '支払い済み編集不可', (select asset_a from test_money_context),
    'テストカード', to_char(current_date, 'YYYY-MM')
  ),
  'P0001', '支払い取消後に編集してください', '支払い済みの減額・返金明細は編集できない'
);

select lives_ok(format('select public.undo_card_payment(%L)', (select card_tx_b from test_money_context)), '減額・返金の支払いを取り消せる');
select lives_ok(format('select public.undo_card_payment(%L)', (select card_tx_a from test_money_context)), '残りの通常利用の支払いも取り消せる');
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '全取消で残高が1000に戻る');

select throws_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null)',
    (select card_tx_b from test_money_context), 'expense', -100, current_date,
    '食費', '通常支出マイナス不可', (select asset_a from test_money_context)
  ),
  'P0001', '金額は1以上にしてください', '通常支出をマイナス金額へ編集しようとすると拒否される'
);

select throws_ok(
  format(
    'select public.update_transaction_with_balance(%L, %L, %s, %L, %L, %L, %L, null, %L, %L)',
    (select card_tx_b from test_money_context), 'credit', 0, current_date,
    'ファッション', '0円不可', (select asset_a from test_money_context),
    'テストカード', to_char(current_date, 'YYYY-MM')
  ),
  'P0001', '金額は1以上にしてください', 'クレカ明細の0円は拒否される'
);

select throws_ok(
  format(
    'select public.create_transaction_with_balance(%L, %s, %L, %L, %L, %L)',
    'expense', -1, current_date, '食費', '不正金額', (select asset_a from test_money_context)
  ),
  'P0001', '金額は1以上にしてください', '不正な金額は拒否される'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '失敗時に残高は変わらない');

select lives_ok(
  format(
    'select public.create_goal_saving(%L, %s, %L, %L, %L, %L, %L)',
    (select goal_id from test_money_context), 250, current_date,
    (select asset_b from test_money_context), 'transfer',
    (select asset_a from test_money_context), '目標貯金テスト'
  ),
  '口座から目標へ貯金できる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 750::numeric, '貯金元口座が減る');
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 750::numeric, '貯金先口座が増える');
select ok(exists(
  select 1 from public.transactions
  where goal_id = (select goal_id from test_money_context)
    and saving_mode = 'transfer'
    and source_asset_id = (select asset_a from test_money_context)
    and asset_id = (select asset_b from test_money_context)
), '貯金明細が目標と両口座に結び付く');

select lives_ok(
  format(
    'select public.delete_transaction_with_balance(%L)',
    (select id from public.transactions where memo = '目標貯金テスト' limit 1)
  ),
  '口座間貯金を削除できる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '貯金削除で元口座が戻る');
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 500::numeric, '貯金削除で貯金先口座が戻る');

select lives_ok(
  format(
    'select public.create_goal_saving(%L, %s, %L, %L, %L, null, %L)',
    (select goal_id from test_money_context), 300, current_date,
    (select asset_b from test_money_context), 'direct', '直接貯金テスト'
  ),
  '登録外のお金を目標へ直接入れられる'
);
select is((select balance from public.assets where id = (select asset_a from test_money_context)), 1000::numeric, '直接入れる場合は他口座が変わらない');
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 800::numeric, '直接入れる場合は貯金先だけ増える');
select ok(exists(
  select 1 from public.transactions
  where memo = '直接貯金テスト' and saving_mode = 'direct' and source_asset_id is null
), '直接貯金明細は元口座を持たない');

select lives_ok(
  format(
    'select public.delete_transaction_with_balance(%L)',
    (select id from public.transactions where memo = '直接貯金テスト' limit 1)
  ),
  '直接貯金を削除できる'
);
select is((select balance from public.assets where id = (select asset_b from test_money_context)), 500::numeric, '直接貯金削除で貯金先口座が戻る');

select * from finish();
rollback;
