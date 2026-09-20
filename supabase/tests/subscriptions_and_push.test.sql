begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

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
  public.apply_due_recurring('2026-09-19'), 4,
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
  public.apply_due_recurring('2026-09-25'), 0,
  '同じ月に再実行しても二重に記録されない'
);
select is(
  (select balance from public.assets where id = '00000000-0000-4000-8000-0000000000a1'),
  100000::numeric,
  '再実行しても残高は変わらない'
);
select is(
  public.apply_due_recurring('2026-10-01'), 3,
  '翌月は家賃・来月開始・Netflixが記録され、年払いは対象外'
);
select is(
  (select count(*) from public.transactions where memo = '年払い保険'), 1::bigint,
  '年払いは12か月後まで記録されない'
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
