begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(3);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000010',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'recurring-merchant-test@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
) on conflict (id) do nothing;

insert into public.email_recurring_merchants (user_id, card_name, label_key)
values ('00000000-0000-4000-8000-000000000010', '三井住友カード', 'keco');

-- 同じ（カード・利用先）は2回覚えられない
select throws_ok(
  $$insert into public.email_recurring_merchants (user_id, card_name, label_key)
    values ('00000000-0000-4000-8000-000000000010', '三井住友カード', 'keco')$$,
  '23505', null, '同じカード・同じ利用先は重複して覚えない'
);

-- カードが違えば別に覚えられる。カードなし（null）も1回だけ
select lives_ok(
  $$insert into public.email_recurring_merchants (user_id, card_name, label_key)
    values ('00000000-0000-4000-8000-000000000010', '楽天カード', 'keco'),
           ('00000000-0000-4000-8000-000000000010', null, 'keco')$$,
  'カードが違えば別、カードなしも保存できる'
);

select throws_ok(
  $$insert into public.email_recurring_merchants (user_id, card_name, label_key)
    values ('00000000-0000-4000-8000-000000000010', null, 'keco')$$,
  '23505', null, 'カードなしも重複して覚えない'
);

select * from finish();
rollback;
