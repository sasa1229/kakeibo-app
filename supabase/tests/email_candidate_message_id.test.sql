begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(4);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000009',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'email-candidate-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

-- 同じユーザー・同じメールIDは2件目を保存できない
insert into public.email_payment_candidates (user_id, message_id, suspected_amount)
values ('00000000-0000-4000-8000-000000000009', 'msg-1', 100);

select throws_ok(
  $$insert into public.email_payment_candidates (user_id, message_id, suspected_amount)
    values ('00000000-0000-4000-8000-000000000009', 'msg-1', 100)$$,
  '23505', null, '同じメールIDは二重に保存されない'
);

-- 別のメールIDなら保存できる
select lives_ok(
  $$insert into public.email_payment_candidates (user_id, message_id, suspected_amount)
    values ('00000000-0000-4000-8000-000000000009', 'msg-2', 100)$$,
  '別のメールIDは保存できる'
);

-- メールIDなし（Parseurなど）は何件でも保存できる
select lives_ok(
  $$insert into public.email_payment_candidates (user_id, suspected_amount)
    values ('00000000-0000-4000-8000-000000000009', 100), ('00000000-0000-4000-8000-000000000009', 100)$$,
  'メールIDがないものは従来どおり複数保存できる'
);

select is(
  (select count(*)::int from public.email_payment_candidates where user_id = '00000000-0000-4000-8000-000000000009'),
  4, '合計4件'
);

select * from finish();
rollback;
