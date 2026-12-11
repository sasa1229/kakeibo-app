// デモ用アカウントを毎朝もとに戻す DB 関数（マイグレーション）を作る。
// 見本データはその日を基準に「先月と今月」の分を入れ直すので、いつ見ても今月の画面になる。
// 使い方: node scripts/make-demo-reset-migration.mjs [出力するマイグレーションのファイル名]
import { writeFileSync } from 'node:fs'

const q = v => `'${String(v).replace(/'/g, "''")}'`

// [先月/今月, 日, 種類, カテゴリ, 金額, メモ, 払い方, 自動記録]
const rows = [
  ['prev', 1, 'expense', '通信費', 2970, 'スマホ代', 'mizuho', true],
  ['prev', 1, 'expense', '娯楽・趣味', 1490, 'Netflix', 'rakuten', true],
  ['prev', 2, 'expense', '食費', 2650, 'スーパー', 'rakuten'],
  ['prev', 3, 'expense', '食費', 580, 'コンビニ', 'paypay'],
  ['prev', 4, 'expense', '交通費', 3000, 'Suicaチャージ', 'rakuten'],
  ['prev', 5, 'expense', '食費', 1150, 'ランチ', 'paypay'],
  ['prev', 6, 'expense', '日用品', 1480, 'ドラッグストア', 'wallet'],
  ['prev', 7, 'expense', '食費', 3240, 'スーパー', 'rakuten'],
  ['prev', 9, 'expense', '食費', 540, 'カフェ', 'paypay'],
  ['prev', 10, 'expense', '交際費', 4500, '飲み会', 'wallet'],
  ['prev', 11, 'expense', 'ファッション', 5990, 'ニット', 'paidy'],
  ['prev', 12, 'expense', '食費', 2880, 'スーパー', 'rakuten'],
  ['prev', 14, 'expense', '食費', 720, 'コンビニ', 'wallet'],
  ['prev', 15, 'expense', '美容・コスメ', 2420, 'リップ', 'paidy'],
  ['prev', 16, 'expense', '食費', 1080, 'ランチ', 'paypay'],
  ['prev', 17, 'expense', '娯楽・趣味', 1900, '映画', 'rakuten'],
  ['prev', 18, 'income', 'その他収入', 2400, 'フリマ', 'paypay'],
  ['prev', 19, 'expense', '食費', 3560, 'スーパー', 'rakuten'],
  ['prev', 20, 'expense', '交通費', 2000, 'Suicaチャージ', 'rakuten'],
  ['prev', 21, 'expense', '日用品', 980, 'ドラッグストア', 'paypay'],
  ['prev', 22, 'expense', '食費', 610, 'カフェ', 'paypay'],
  ['prev', 24, 'expense', '食費', 2970, 'スーパー', 'rakuten'],
  ['prev', 25, 'income', 'バイト', 185000, '給料', 'mizuho'],
  ['prev', 26, 'expense', '交際費', 6200, '誕生日プレゼント', 'rakuten'],
  ['prev', 27, 'expense', '食費', 1320, 'ランチ', 'paypay'],
  ['prev', 28, 'expense', '医療・薬', 1800, '病院', 'wallet'],
  ['prev', 28, 'expense', '食費', 3110, 'スーパー', 'rakuten'],
  ['prev', 28, 'expense', '娯楽・趣味', 2860, '漫画', 'paidy'],
  ['prev', 28, 'expense', '食費', 830, 'コンビニ', 'paypay'],
  ['prev', 6, 'expense', '日用品', 1980, 'ホームセンター', 'aeon'],
  ['prev', 13, 'expense', '食費', 3200, 'イオン', 'aeon'],
  ['prev', 20, 'expense', 'ファッション', 2450, 'くつ下・肌着', 'aeon'],
  ['prev', 23, 'expense', '食費', 1650, 'イオン', 'aeon'],
  ['prev', 27, 'expense', '娯楽・趣味', 890, '映画（イオンシネマ）', 'aeon'],
  ['cur', 1, 'expense', '通信費', 2970, 'スマホ代', 'mizuho', true],
  ['cur', 1, 'expense', '娯楽・趣味', 1490, 'Netflix', 'rakuten', true],
  ['cur', 1, 'expense', '食費', 2480, 'スーパー', 'wallet'],
  ['cur', 1, 'expense', '交通費', 3000, 'Suicaチャージ', 'rakuten'],
  ['cur', 2, 'expense', '食費', 650, 'コンビニ', 'paypay'],
  ['cur', 3, 'expense', '食費', 1100, 'ランチ', 'rakuten'],
  ['cur', 4, 'expense', '食費', 3120, 'スーパー', 'rakuten'],
  ['cur', 4, 'expense', '日用品', 1280, 'ドラッグストア', 'paypay'],
  ['cur', 5, 'expense', '食費', 520, 'カフェ', 'paypay'],
  ['cur', 6, 'expense', '食費', 430, 'コンビニ', 'wallet'],
  ['cur', 6, 'expense', '美容・コスメ', 1650, '化粧水', 'paidy'],
  ['cur', 7, 'expense', '食費', 2860, 'スーパー', 'rakuten'],
  ['cur', 7, 'expense', '娯楽・趣味', 1900, '映画', 'rakuten'],
  ['cur', 8, 'expense', '食費', 980, 'ランチ', 'paypay'],
  ['cur', 9, 'expense', '食費', 3450, 'スーパー', 'rakuten'],
  ['cur', 9, 'expense', '娯楽・趣味', 2860, '漫画', 'paidy'],
  ['cur', 10, 'expense', '食費', 610, 'カフェ', 'paypay'],
  ['cur', 10, 'expense', '日用品', 860, 'ドラッグストア', 'wallet'],
  ['cur', 10, 'expense', '交通費', 2000, 'Suicaチャージ', 'rakuten'],
  ['cur', 11, 'expense', '食費', 540, 'コンビニ', 'wallet'],
  ['cur', 12, 'expense', '食費', 2780, 'スーパー', 'rakuten'],
  ['cur', 12, 'expense', '食費', 900, 'コンビニ', 'paypay'],
  ['cur', 12, 'expense', 'ファッション', 3990, 'ユニクロ', 'rakuten'],
  ['cur', 13, 'expense', '食費', 1050, 'ランチ', 'paypay'],
  ['cur', 13, 'expense', '娯楽・趣味', 2800, 'ゲーム', 'rakuten'],
  ['cur', 14, 'expense', '食費', 2690, 'スーパー', 'rakuten'],
  ['cur', 16, 'expense', '食費', 2950, 'スーパー', 'rakuten'],
  ['cur', 18, 'expense', '食費', 760, 'コンビニ', 'paypay'],
  ['cur', 20, 'expense', '日用品', 1120, 'ドラッグストア', 'paypay'],
  ['cur', 21, 'expense', '食費', 3080, 'スーパー', 'rakuten'],
  ['cur', 23, 'expense', '交際費', 3500, 'カラオケ', 'wallet'],
  ['cur', 26, 'expense', '食費', 2640, 'スーパー', 'rakuten'],
  ['cur', 28, 'expense', '食費', 1150, 'ランチ', 'paypay'],
  ['cur', 3, 'expense', '食費', 2280, 'イオン', 'aeon'],
  ['cur', 11, 'expense', '日用品', 1340, 'ホームセンター', 'aeon'],
]

const budgets = [['食費', 30000], ['日用品', 5000], ['交通費', 6000], ['通信費', 3000], ['娯楽・趣味', 8000], ['美容・コスメ', 5000], ['交際費', 10000], ['ファッション', 8000], ['その他支出', 3000],
  ['__hand_amount', 60000], ['__income', 185000], ['__card_payment_due', 18000], ['__saving_target', 30000], ['__deferredtotal', 20000]]

const txLines = rows.map(([month, day, type, category, amount, memo, pay, recurring = false]) => {
  const dateExpr = `(${month === 'prev' ? 'v_prev' : 'v_cur'} + ${day - 1})`
  const guard = month === 'cur' ? `  if ${dateExpr} <= v_today then\n  ` : '  '
  const end = month === 'cur' ? '\n  end if;' : ''
  const card = pay === 'rakuten' ? ['credit', '楽天カード', 'v_mizuho'] : pay === 'aeon' ? ['credit', 'イオンカード', 'v_wallet'] : pay === 'paidy' ? ['deferred', 'ペイディ', 'v_mizuho'] : null
  const body = card
    ? `insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, credit_card, is_credit, billing_month, is_paid, is_recurring, created_at)
    values (v_user, ${q(card[0])}, ${amount}, ${dateExpr}, ${q(category)}, ${q(memo)}, ${card[2]}, ${q(card[1])}, ${card[0] === 'credit'}, to_char(${dateExpr} + interval '1 month', 'YYYY-MM'), false, ${recurring}, (${dateExpr})::timestamp + interval '3 hours');`
    : `insert into public.transactions (user_id, type, amount, date, category, memo, asset_id, is_recurring, created_at)
    values (v_user, ${q(type)}, ${amount}, ${dateExpr}, ${q(category)}, ${q(memo)}, v_${pay}, ${recurring}, (${dateExpr})::timestamp + interval '3 hours');`
  return guard + body + end
}).join('\n')

const budgetLines = budgets.map(([key, amount]) =>
  `  insert into public.budgets (user_id, category, amount) values (v_user, '__period:calendar:' || to_char(v_today, 'YYYY-MM') || ':' || ${q(encodeURIComponent(key))}, ${amount});`).join('\n')

const sql = `-- デモ用アカウント（ポートフォリオで誰でも触れる見本）を毎朝もとに戻す。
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

${txLines}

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

${budgetLines}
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
`
// 作るたびに新しいマイグレーションとして出す（引数で名前を指定。既定は最新の版）
const target = process.argv[2] || '20261114000400_demo_reset_goal_asset.sql'
writeFileSync(new URL(`../supabase/migrations/${target}`, import.meta.url), sql)
console.log('ok', rows.length)
