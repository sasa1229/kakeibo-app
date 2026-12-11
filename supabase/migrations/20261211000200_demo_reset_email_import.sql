-- デモ用アカウント（ポートフォリオで誰でも触れる見本）を毎朝もとに戻す。
-- 対象のアカウントは Vault の demo_user_id、パスワードは demo_password（ある場合だけ戻す）。
-- このファイルは scripts/make-demo-reset-migration.mjs で作る

create or replace function public.reset_demo_account()
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_user uuid;
  v_password text;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_cur date := date_trunc('month', (now() at time zone 'Asia/Tokyo'))::date;
  v_prev date := (date_trunc('month', (now() at time zone 'Asia/Tokyo')) - interval '1 month')::date;
  v_mizuho uuid; v_wallet uuid; v_paypay uuid; v_saving uuid;
begin
  select decrypted_secret::uuid into v_user from vault.decrypted_secrets where name = 'demo_user_id';
  if v_user is null then return; end if;
  select decrypted_secret into v_password from vault.decrypted_secrets where name = 'demo_password';

  -- 触られたデータ・通知・連携をすべて消す
  delete from public.advance_receipts where user_id = v_user;
  delete from public.transactions where user_id = v_user;
  delete from public.recurring_schedules where user_id = v_user;
  delete from public.planned_payments where user_id = v_user;
  delete from public.payment_histories where user_id = v_user;
  delete from public.payment_services where user_id = v_user;
  delete from public.credit_cards where user_id = v_user;
  delete from public.assets where user_id = v_user;
  delete from public.budgets where user_id = v_user;
  delete from public.goals where user_id = v_user;
  delete from public.categorization_rules where user_id = v_user;
  delete from public.favorites where user_id = v_user;
  delete from public.notification_settings where user_id = v_user;
  delete from public.push_subscriptions where user_id = v_user;
  delete from public.notification_log where user_id = v_user;
  delete from public.categories where user_id = v_user;
  delete from public.email_payment_candidates where user_id = v_user;
  delete from auth.identities where user_id = v_user and provider <> 'email';
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"demo": true}'::jsonb where id = v_user;
  if v_password is not null and length(v_password) >= 6 then
    update auth.users set encrypted_password = crypt(v_password, gen_salt('bf')) where id = v_user;
  end if;

  perform public.insert_default_categories(v_user);
  update public.profiles
    set categories_initialized = true, goals_initialized = true, budget_mode = 'calendar', payday = 25,
        hide_amounts = false, avatar_emoji = null, display_name = 'デモ', email_import_token = null
    where id = v_user;

  insert into public.assets (user_id, name, type, balance, color, icon, include_in_balance, sort_order) values
    (v_user, 'みずほ銀行', 'bank', 182400, '#1d4e8f', 'bank', true, 1),
    (v_user, '財布', 'cash', 8320, '#f97316', 'cash', true, 2),
    (v_user, 'PayPay', 'ewallet', 3450, '#ef4444', 'ewallet', true, 3),
    (v_user, '貯金用口座', 'savings', 150000, '#10b981', 'savings', false, 4);
  select id into v_mizuho from public.assets where user_id = v_user and name = 'みずほ銀行';
  select id into v_wallet from public.assets where user_id = v_user and name = '財布';
  select id into v_paypay from public.assets where user_id = v_user and name = 'PayPay';
  select id into v_saving from public.assets where user_id = v_user and name = '貯金用口座';

  insert into public.payment_services (user_id, name, kind, color, sort_order, billing_day, billing_asset_id) values
    (v_user, '楽天カード', 'credit_card', '#ef4444', 1, 27, v_mizuho),
    (v_user, 'ペイディ', 'deferred', '#8b5cf6', 2, 10, v_mizuho),
    (v_user, 'イオンカード', 'credit_card', '#3b82f6', 3, 20, v_wallet);

  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 2970, (v_prev + 0), '通信費', 'スマホ代', v_mizuho, true, ((v_prev + 0))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1490, (v_prev + 0), '娯楽・趣味', 'Netflix', v_mizuho, '楽天カード', true, to_char((v_prev + 0) + interval '1 month', 'YYYY-MM'), false, true, ((v_prev + 0))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2650, (v_prev + 1), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_prev + 1) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 1))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 580, (v_prev + 2), '食費', 'コンビニ', v_paypay, false, ((v_prev + 2))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3000, (v_prev + 3), '交通費', 'Suicaチャージ', v_mizuho, '楽天カード', true, to_char((v_prev + 3) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 3))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1150, (v_prev + 4), '食費', 'ランチ', v_paypay, false, ((v_prev + 4))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1480, (v_prev + 5), '日用品', 'ドラッグストア', v_wallet, false, ((v_prev + 5))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3240, (v_prev + 6), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_prev + 6) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 6))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 540, (v_prev + 8), '食費', 'カフェ', v_paypay, false, ((v_prev + 8))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 4500, (v_prev + 9), '交際費', '飲み会', v_wallet, false, ((v_prev + 9))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'deferred', 5990, (v_prev + 10), 'ファッション', 'ニット', v_mizuho, 'ペイディ', false, to_char((v_prev + 10) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 10))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2880, (v_prev + 11), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_prev + 11) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 11))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 720, (v_prev + 13), '食費', 'コンビニ', v_wallet, false, ((v_prev + 13))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'deferred', 2420, (v_prev + 14), '美容・コスメ', 'リップ', v_mizuho, 'ペイディ', false, to_char((v_prev + 14) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 14))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1080, (v_prev + 15), '食費', 'ランチ', v_paypay, false, ((v_prev + 15))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1900, (v_prev + 16), '娯楽・趣味', '映画', v_mizuho, '楽天カード', true, to_char((v_prev + 16) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 16))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'income', 2400, (v_prev + 17), 'その他収入', 'フリマ', v_paypay, false, ((v_prev + 17))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3560, (v_prev + 18), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_prev + 18) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 18))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2000, (v_prev + 19), '交通費', 'Suicaチャージ', v_mizuho, '楽天カード', true, to_char((v_prev + 19) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 19))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 980, (v_prev + 20), '日用品', 'ドラッグストア', v_paypay, false, ((v_prev + 20))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 610, (v_prev + 21), '食費', 'カフェ', v_paypay, false, ((v_prev + 21))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2970, (v_prev + 23), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_prev + 23) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 23))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'income', 185000, (v_prev + 24), 'バイト', '給料', v_mizuho, false, ((v_prev + 24))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 6200, (v_prev + 25), '交際費', '誕生日プレゼント', v_mizuho, '楽天カード', true, to_char((v_prev + 25) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 25))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1320, (v_prev + 26), '食費', 'ランチ', v_paypay, false, ((v_prev + 26))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1800, (v_prev + 27), '医療・薬', '病院', v_wallet, false, ((v_prev + 27))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3110, (v_prev + 27), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_prev + 27) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 27))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'deferred', 2860, (v_prev + 27), '娯楽・趣味', '漫画', v_mizuho, 'ペイディ', false, to_char((v_prev + 27) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 27))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 830, (v_prev + 27), '食費', 'コンビニ', v_paypay, false, ((v_prev + 27))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1980, (v_prev + 5), '日用品', 'ホームセンター', v_wallet, 'イオンカード', true, to_char((v_prev + 5) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 5))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3200, (v_prev + 12), '食費', 'イオン', v_wallet, 'イオンカード', true, to_char((v_prev + 12) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 12))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2450, (v_prev + 19), 'ファッション', 'くつ下・肌着', v_wallet, 'イオンカード', true, to_char((v_prev + 19) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 19))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1650, (v_prev + 22), '食費', 'イオン', v_wallet, 'イオンカード', true, to_char((v_prev + 22) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 22))::timestamp + interval '3 hours');
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 890, (v_prev + 26), '娯楽・趣味', '映画（イオンシネマ）', v_wallet, 'イオンカード', true, to_char((v_prev + 26) + interval '1 month', 'YYYY-MM'), false, false, ((v_prev + 26))::timestamp + interval '3 hours');
  if (v_cur + 0) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 2970, (v_cur + 0), '通信費', 'スマホ代', v_mizuho, true, ((v_cur + 0))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 0) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1490, (v_cur + 0), '娯楽・趣味', 'Netflix', v_mizuho, '楽天カード', true, to_char((v_cur + 0) + interval '1 month', 'YYYY-MM'), false, true, ((v_cur + 0))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 0) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 2480, (v_cur + 0), '食費', 'スーパー', v_wallet, false, ((v_cur + 0))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 0) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3000, (v_cur + 0), '交通費', 'Suicaチャージ', v_mizuho, '楽天カード', true, to_char((v_cur + 0) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 0))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 1) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 650, (v_cur + 1), '食費', 'コンビニ', v_paypay, false, ((v_cur + 1))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 2) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1100, (v_cur + 2), '食費', 'ランチ', v_mizuho, '楽天カード', true, to_char((v_cur + 2) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 2))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 3) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3120, (v_cur + 3), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 3) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 3))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 3) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1280, (v_cur + 3), '日用品', 'ドラッグストア', v_paypay, false, ((v_cur + 3))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 4) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 520, (v_cur + 4), '食費', 'カフェ', v_paypay, false, ((v_cur + 4))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 5) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 430, (v_cur + 5), '食費', 'コンビニ', v_wallet, false, ((v_cur + 5))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 5) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'deferred', 1650, (v_cur + 5), '美容・コスメ', '化粧水', v_mizuho, 'ペイディ', false, to_char((v_cur + 5) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 5))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 6) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2860, (v_cur + 6), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 6) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 6))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 6) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1900, (v_cur + 6), '娯楽・趣味', '映画', v_mizuho, '楽天カード', true, to_char((v_cur + 6) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 6))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 7) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 980, (v_cur + 7), '食費', 'ランチ', v_paypay, false, ((v_cur + 7))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 8) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3450, (v_cur + 8), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 8) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 8))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 8) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'deferred', 2860, (v_cur + 8), '娯楽・趣味', '漫画', v_mizuho, 'ペイディ', false, to_char((v_cur + 8) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 8))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 9) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 610, (v_cur + 9), '食費', 'カフェ', v_paypay, false, ((v_cur + 9))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 9) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 860, (v_cur + 9), '日用品', 'ドラッグストア', v_wallet, false, ((v_cur + 9))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 9) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2000, (v_cur + 9), '交通費', 'Suicaチャージ', v_mizuho, '楽天カード', true, to_char((v_cur + 9) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 9))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 10) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 540, (v_cur + 10), '食費', 'コンビニ', v_wallet, false, ((v_cur + 10))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 11) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2780, (v_cur + 11), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 11) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 11))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 11) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 900, (v_cur + 11), '食費', 'コンビニ', v_paypay, false, ((v_cur + 11))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 11) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3990, (v_cur + 11), 'ファッション', 'ユニクロ', v_mizuho, '楽天カード', true, to_char((v_cur + 11) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 11))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 12) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1050, (v_cur + 12), '食費', 'ランチ', v_paypay, false, ((v_cur + 12))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 12) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2800, (v_cur + 12), '娯楽・趣味', 'ゲーム', v_mizuho, '楽天カード', true, to_char((v_cur + 12) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 12))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 13) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2690, (v_cur + 13), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 13) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 13))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 15) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2950, (v_cur + 15), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 15) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 15))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 17) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 760, (v_cur + 17), '食費', 'コンビニ', v_paypay, false, ((v_cur + 17))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 19) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1120, (v_cur + 19), '日用品', 'ドラッグストア', v_paypay, false, ((v_cur + 19))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 20) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 3080, (v_cur + 20), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 20) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 20))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 22) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 3500, (v_cur + 22), '交際費', 'カラオケ', v_wallet, false, ((v_cur + 22))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 25) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2640, (v_cur + 25), '食費', 'スーパー', v_mizuho, '楽天カード', true, to_char((v_cur + 25) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 25))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 27) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, 'expense', 1150, (v_cur + 27), '食費', 'ランチ', v_paypay, false, ((v_cur + 27))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 2) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 2280, (v_cur + 2), '食費', 'イオン', v_wallet, 'イオンカード', true, to_char((v_cur + 2) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 2))::timestamp + interval '3 hours');
  end if;
  if (v_cur + 10) <= v_today then
  insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, 'credit', 1340, (v_cur + 10), '日用品', 'ホームセンター', v_wallet, 'イオンカード', true, to_char((v_cur + 10) + interval '1 month', 'YYYY-MM'), false, false, ((v_cur + 10))::timestamp + interval '3 hours');
  end if;

  -- ペイディは10日引き落とし。過ぎていたら今月分を支払い済みにする
  if v_cur + 9 <= v_today then
    insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, payment_ref_ids, is_paid, created_at)
    select v_user, 'payment', sum(amount), v_cur + 9, 'クレカ支払い', 'ペイディ', v_mizuho, array_agg(id), true, (v_cur + 9)::timestamp + interval '9 hours'
    from public.transactions
    where user_id = v_user and credit_card = 'ペイディ' and billing_month = to_char(v_cur, 'YYYY-MM') and coalesce(is_paid, false) = false
    having count(*) > 0;
    update public.transactions set is_paid = true
    where user_id = v_user and credit_card = 'ペイディ' and billing_month = to_char(v_cur, 'YYYY-MM') and type = 'deferred';
  end if;

  -- 立替：飲み会 ¥8,000 のうち、ゆかさんの分 ¥4,000
  if v_cur + 7 <= v_today then
    insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, advance_amount, advance_person, created_at)
    values (v_user, 'expense', 8000, v_cur + 7, '交際費', '飲み会', v_paypay, 4000, 'ゆか', (v_cur + 7)::timestamp + interval '12 hours');
  end if;

  insert into public.recurring_schedules (user_id, name, amount, category, payment_day, payment_months, start_month, asset_id, credit_card, is_credit, is_active, last_paid_month) values
    (v_user, 'Netflix', 1490, '娯楽・趣味', 1, 1, to_char(v_prev, 'YYYY-MM'), v_mizuho, '楽天カード', true, true, to_char(v_cur, 'YYYY-MM')),
    (v_user, 'スマホ代', 2970, '通信費', 1, 1, to_char(v_prev, 'YYYY-MM'), v_mizuho, null, false, true, to_char(v_cur, 'YYYY-MM'));

  -- 貯金目標は口座を選ぶ（目標の金額＝その口座の残高）
  insert into public.goals (user_id, label, target_amount, color, keyword, due_date, is_event, priority, asset_id, manual_amount) values
    (v_user, '東京移住費', 300000, '#3b82f6', '東京移住費', to_char(v_cur + interval '4 months', 'YYYY') || '年' || to_char(v_cur + interval '4 months', 'FMMM') || '月', false, 1, v_saving, null),
    (v_user, '生活防衛費', 500000, '#10b981', '生活防衛費', '', false, 2, null, 20000);

  -- 今後の支払い予定（口座払いとカード払い、日付と月だけ、をまぜる）
  insert into public.planned_payments (user_id, memo, amount, category, due_date, due_month, pay_method, is_done) values
    (v_user, '美容院', 6600, '美容・コスメ', v_today + 5, null, 'a:' || v_wallet, false),
    (v_user, '冬のコート', 18900, 'ファッション', v_today + 9, null, 'c:楽天カード', false),
    (v_user, '友だちの結婚祝い', 30000, '交際費', null, to_char(v_cur + interval '1 month', 'YYYY-MM'), 'a:' || v_mizuho, false),
    (v_user, 'ワイヤレスイヤホン', 12800, '娯楽・趣味', null, to_char(v_cur + interval '1 month', 'YYYY-MM'), 'c:イオンカード', false),
    (v_user, '健康診断', 5500, '医療・薬', (v_cur + interval '2 months')::date + 14, null, 'a:' || v_mizuho, false);

  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E9%A3%9F%E8%B2%BB', 30000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E6%97%A5%E7%94%A8%E5%93%81', 5000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E4%BA%A4%E9%80%9A%E8%B2%BB', 6000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E9%80%9A%E4%BF%A1%E8%B2%BB', 3000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E5%A8%AF%E6%A5%BD%E3%83%BB%E8%B6%A3%E5%91%B3', 8000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E7%BE%8E%E5%AE%B9%E3%83%BB%E3%82%B3%E3%82%B9%E3%83%A1', 5000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E4%BA%A4%E9%9A%9B%E8%B2%BB', 10000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E3%83%95%E3%82%A1%E3%83%83%E3%82%B7%E3%83%A7%E3%83%B3', 8000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '%E3%81%9D%E3%81%AE%E4%BB%96%E6%94%AF%E5%87%BA', 3000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '__hand_amount', 60000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '__income', 185000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '__card_payment_due', 18000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '__saving_target', 30000);
  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || '__deferredtotal', 20000);
end;
$$;

revoke all on function public.reset_demo_account() from public, anon, authenticated;

-- 毎朝4時（日本時間）にもとに戻す
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('reset-demo-account', '0 19 * * *', 'select public.reset_demo_account()');
  end if;
end
$do$;
