begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(25);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'subscription-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.profiles (id, email, display_name)
values ('00000000-0000-4000-8000-000000000002', 'subscription-test@example.invalid', 'サブスクテスト')
on conflict (id) do nothing;

insert into public.assets (id, user_id, name, type, balance)
values (
  '00000000-0000-4000-8000-0000000000a1',
  '00000000-0000-4000-8000-000000000002', 'サブスクテスト口座', 'bank', 200000
);

-- 「紐づけ先の口座が見つからない」場合のための、別の利用者の口座。
-- 存在しない口座IDは外部キーで登録できないので、本人からは見えない（RLS・user_id が違う）口座で代わりにする
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'subscription-other@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.assets (id, user_id, name, type, balance)
values (
  '00000000-0000-4000-8000-0000000000ff',
  '00000000-0000-4000-8000-000000000003', '別の人の口座', 'bank', 0
);

insert into public.recurring_schedules (
  user_id, name, amount, category, payment_day, payment_months,
  asset_id, credit_card, is_credit, is_active, start_month
) values
  ('00000000-0000-4000-8000-000000000002', '家賃', 50000, '住居', 1, 1,
   '00000000-0000-4000-8000-0000000000a1', null, false, true, '2026-08'),
  ('00000000-0000-4000-8000-000000000002', '年払い保険', 12000, '保険', 1, 12,
   null, null, false, true, '2026-09'),
  ('00000000-0000-4000-8000-000000000002', '来月開始', 3000, 'その他', 1, 1,
   null, null, false, true, '2026-10'),
  ('00000000-0000-4000-8000-000000000002', 'Netflix', 1490, '娯楽', 1, 1,
   null, 'テストカード', true, true, '2026-09');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select is(
  (public.apply_due_recurring('2026-09-19')->>'created')::int, 4,
  '開始月から今月までの対象分（家賃2か月・年払い1件・Netflix1件）が記録される'
);
select is(
  (select balance from public.assets where id = '00000000-0000-4000-8000-0000000000a1'),
  100000::numeric,
  '口座払いの定期支出は残高から引かれる'
);
select is(
  (select count(*) from public.transactions where memo = '家賃'), 2::bigint,
  '家賃は8月分と9月分が記録される'
);
select is(
  (select array_agg(date::text order by date) from public.transactions where memo = '家賃'),
  array['2026-08-01', '2026-09-01'],
  '明細の日付は各月の1日になる'
);
select is(
  (select type || '/' || billing_month || '/' || is_paid::text from public.transactions where memo = 'Netflix'),
  'credit/2026-10/false',
  'クレカ払いは未払いのクレカ明細として翌月請求で記録される'
);
select is(
  (select last_paid_month from public.recurring_schedules where name = '家賃'), '2026-09',
  '最終記録月が更新される'
);
select is(
  (select count(*) from public.transactions where memo = '来月開始'), 0::bigint,
  '開始月より前は記録されない'
);
select is(
  (public.apply_due_recurring('2026-09-25')->>'created')::int, 0,
  '同じ月に再実行しても二重に記録されない'
);
select is(
  (select balance from public.assets where id = '00000000-0000-4000-8000-0000000000a1'),
  100000::numeric,
  '再実行しても残高は変わらない'
);
select is(
  (public.apply_due_recurring('2026-10-01')->>'created')::int, 3,
  '翌月は家賃・来月開始・Netflixが記録され、年払いは対象外'
);
select is(
  (select count(*) from public.transactions where memo = '年払い保険'), 1::bigint,
  '年払いは12か月後まで記録されない'
);

-- 自動記録された明細を手動で削除したら、その分の最終記録月はロールバックされ、
-- 次回の自動記録で同じ月がもう一度記録される
select public.delete_transaction_with_balance(
  (select id from public.transactions where memo = '来月開始' order by date limit 1)
);
select is(
  (select last_paid_month from public.recurring_schedules where name = '来月開始'), null,
  '明細を削除すると、その分の最終記録月はロールバックされる'
);
select is(
  (select count(*) from public.transactions where memo = '来月開始'), 0::bigint,
  '削除直後は明細が残っていない'
);
select ok(
  (public.apply_due_recurring('2026-11-05')->>'created')::int > 0,
  '次回の自動記録が実行される'
);
select is(
  (select count(*) from public.transactions where memo = '来月開始' and date = '2026-10-01'), 1::bigint,
  '削除された月がもう一度記録される'
);

-- ON/OFFの繰り返しなどでlast_paid_monthが古い状態に戻っても、既に明細がある月は重複して作られない
update public.recurring_schedules set last_paid_month = '2026-09' where name = '家賃';
select is(
  (select count(*) from public.transactions where memo = '家賃'), 4::bigint,
  '重複チェック前の家賃の明細件数は4件'
);
select is(
  (public.apply_due_recurring('2026-11-05')->>'created')::int, 0,
  'last_paid_monthが巻き戻っていても、既に明細がある月は重複して作られない'
);
select is(
  (select count(*) from public.transactions where memo = '家賃'), 4::bigint,
  '家賃の明細件数は増えない'
);
select is(
  (select last_paid_month from public.recurring_schedules where name = '家賃'), '2026-11',
  '既存の明細を確認したうえでlast_paid_monthは正しい月まで戻される'
);

-- 紐づけていた口座が削除されていた場合：記録はするが、asset_missing件数で知らせる
insert into public.recurring_schedules (
  user_id, name, amount, category, payment_day, payment_months,
  asset_id, credit_card, is_credit, is_active, start_month
) values (
  '00000000-0000-4000-8000-000000000002', '口座が消えたサブスク', 980, '娯楽', 1, 1,
  '00000000-0000-4000-8000-0000000000ff', null, false, true, '2026-11'
);
select is(
  (public.apply_due_recurring('2026-11-05')->>'asset_missing')::int, 1,
  '紐づけ先の口座が見つからない分はasset_missingに数えられる'
);
select is(
  (select asset_id from public.transactions where memo = '口座が消えたサブスク'), null,
  '口座が見つからない分は明細自体は記録され、asset_idはnullになる'
);

select lives_ok(
  $$select public.register_push_subscription('https://push.example.invalid/endpoint-1', 'p256dh-key', 'auth-key', 'test-agent')$$,
  '通知の購読を登録できる'
);
select lives_ok(
  $$select public.register_push_subscription('https://push.example.invalid/endpoint-1', 'p256dh-key-2', 'auth-key-2', 'test-agent')$$,
  '同じ端末の再登録もできる'
);
select is(
  (select count(*) from public.push_subscriptions where endpoint = 'https://push.example.invalid/endpoint-1'),
  1::bigint,
  '同じ端末の購読は1件にまとまる'
);
select throws_ok(
  'select * from public.notification_log', '42501', null,
  '送信ログは利用者から読めない'
);

select * from finish();
rollback;
