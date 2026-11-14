# スマホ通知（カード引き落としのお知らせ）

引き落とし日の N 日前（設定画面で 当日〜14日前）に、スマホへ次の内容を通知します。

- 引き落とし額（未払いのクレカ・後払い明細の合計）
- 引き落とし口座の残高（足りない可能性があれば警告）

仕組みは Web Push です。毎朝 9 時ごろ（日本時間）、Supabase の定期実行が Edge Function `push-notify` を呼び出し、
通知を ON にしている人の端末へ送ります。同じ通知は 1 日に 1 回しか送りません（`notification_log`）。

## 1. 初回セットアップ（管理者が 1 回だけ）

### 1-1. VAPID 鍵を作る

```powershell
node scripts/generate-vapid-keys.mjs
```

表示された 2 つの値を、次のように保存します。**秘密鍵は Git に入れません。**

| 値 | 保存先 |
|---|---|
| 公開鍵 | `.env.local` と Vercel の環境変数 `VITE_VAPID_PUBLIC_KEY` |
| 公開鍵 | Supabase Secrets `VAPID_PUBLIC_KEY` |
| 秘密鍵 | Supabase Secrets `VAPID_PRIVATE_KEY` |

### 1-2. Supabase へ反映する

```powershell
npx supabase secrets set VAPID_PUBLIC_KEY=<公開鍵> VAPID_PRIVATE_KEY=<秘密鍵> VAPID_SUBJECT=mailto:<連絡先メール> CRON_SECRET=<ランダムな長い文字列>
npx supabase db push --dry-run
npx supabase db push
npx supabase functions deploy push-notify
```

`db push` は次のマイグレーションを適用します（サブスク自動記録の関数も同じファイルです）。

- `20260919000100_subscriptions_and_push.sql`

### 1-3. 毎朝の定期実行を登録する

Supabase の SQL Editor で 1 回だけ実行します（`<PROJECT_REF>` と `<CRON_SECRET>` は置き換える）。
`pg_cron` と `pg_net` は Dashboard の Database → Extensions で有効にしておきます。

```sql
select vault.create_secret('<CRON_SECRET>', 'push_cron_secret');

select cron.schedule(
  'daily-card-reminders',
  '0 * * * *',  -- 1時間ごと（カードの通知は 9:00 JST だけ。記録・予算・振り返りは各自の設定時間）
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/push-notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')
    ),
    body := '{"mode":"cron"}'::jsonb
  );
  $$
);
```

止めるときは `select cron.unschedule('daily-card-reminders');` です。

## 2. 使う人の操作

1. アプリの「設定 → スマホ通知」で ON にし、ブラウザの許可ダイアログで「許可」を選ぶ。
2. 「お知らせのタイミング」を選ぶ（例：3日前）。
3. 「この端末にテスト通知を送る」で届くか確認する。

### iPhone・iPad

iOS 16.4 以上で、**Safari の共有ボタンから「ホーム画面に追加」したアプリを開いた状態**でのみ通知を使えます。
ホーム画面に追加していない Safari では、設定画面にその旨が表示されます。

## 3. 通知の判定ルール

- 対象は `is_paid = false` の `credit` / `deferred` 明細で、`billing_month` が「通知日 + N 日」の月のもの。ポイント充当（`card_credit`）は差し引く。
- 引き落とし日と口座は、カテゴリ管理のカード（`payment_services`）の設定を使う。未設定の項目は以前の `credit_cards` で補う。日が未設定のカードは通知しない。どのカードにも当たらない明細だけ `profiles.credit_payday` を使う。口座が未設定なら、明細の引き落とし先（1つに決まるときだけ）を使う。
- 31 日など、その月にない日付は月末に丸める。
- 引き落とし額が 0 円以下（ポイント利用で相殺など）の場合は通知しない。
- 判定ロジックは `supabase/functions/_shared/cardReminders.js`、テストは `tests/cardReminders.test.js`。

## 4. うまくいかないとき

| 症状 | 確認すること |
|---|---|
| 設定画面に「通知の設定がまだ完了していません」と出る | `VITE_VAPID_PUBLIC_KEY` を設定して再デプロイしたか |
| テスト通知が届かない | Supabase の Functions ログ（`push-notify`）。`Server is not configured` なら Secrets 未設定 |
| 「通知がブロックされています」 | 端末・ブラウザの設定でこのアプリの通知を許可する |
| 毎朝の通知が来ない | `select * from cron.job_run_details order by start_time desc limit 5;` で実行結果を確認 |
| 一度届いた通知が再送されない | 仕様。同じ日・同じカードは 1 回だけ（`notification_log`） |

## 記録のリマインド・予算の通知・週1回の振り返り（2026-11-14 追加）

- 設定画面の「この端末で通知を受け取る」を ON にした端末に、ON にした通知だけを送ります。
- 定期実行は1時間ごと（`cron.alter_job(1, schedule := '0 * * * *')` で変更済み）。
- 判定は `supabase/functions/_shared/notifications.js`（テスト: `tests/notifications.test.js`）。
