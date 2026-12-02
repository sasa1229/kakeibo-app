# 運用ログ（Edge Function）

Edge Function（`push-notify`・`demo-login`）は、1回の実行ごとに結果をまとめた JSON を1行だけログに出します。
これを見れば「どれくらい失敗しているか」「Web Push を何件送ったか（外部APIの利用量）」が分かります。

作る部品は `supabase/functions/_shared/runLog.js`、テストは `npm run test:run-log` です。

## ログの中身

```json
{"log":"run_summary","fn":"push-notify","kind":"scheduled","ok":true,"status":200,"ms":812,"pushAttempted":3,"pushDelivered":2,"pushExpired":1}
```

| 項目 | 意味 |
|---|---|
| `log` | いつも `run_summary`。検索の目印 |
| `fn` | 関数の名前（`push-notify` / `demo-login`） |
| `kind` | 呼ばれ方。`push-notify` は `scheduled`（1時間ごとの定期実行）か `test`（設定画面のテスト通知） |
| `ok` | 成功したか。失敗のときはエラーログとして出る |
| `status` | 返した HTTP ステータス |
| `ms` | かかった時間（ミリ秒） |
| `reason` | 失敗したときの短い理由（例：`Unauthorized`、`Demo sign-in failed`） |
| `pushAttempted` | Web Push を送ろうとした数（＝外部APIの利用量） |
| `pushDelivered` | 送れた数 |
| `pushExpired` | 端末側で通知が解除されていた数（購読は自動で削除） |
| `pushFailed` | それ以外の理由で送れなかった数 |
| `userErrors` | 定期実行のうち、特定の利用者の処理だけ失敗した数（ほかの人の処理は続ける） |

0件の項目はログに出ません。利用者のIDやメールアドレスは `run_summary` には入れていません。

## 見方

Supabase のダッシュボード → **Logs** → **Edge Functions**（または Logs Explorer）で `run_summary` を検索します。

Logs Explorer で使う SQL の例です（※本番のダッシュボードではまだ動作を確認していません。項目名が違っていたら直してください）。

```sql
-- 直近の実行結果
select timestamp, event_message
from function_logs
where regexp_contains(event_message, 'run_summary')
order by timestamp desc
limit 100
```

```sql
-- 失敗した実行だけ
select timestamp, event_message
from function_logs
where regexp_contains(event_message, 'run_summary')
  and regexp_contains(event_message, '"ok":false')
order by timestamp desc
limit 100
```

## 目安

- `push-notify` の `scheduled` は1時間に1回動きます。`ok:false` が続くときは、VAPID 鍵・`CRON_SECRET`・DB の状態を確認します（`docs/PUSH_NOTIFICATIONS.md`）。
- `pushFailed` が増え続けるときは、Web Push のサービス側の問題か、鍵の設定ミスが考えられます。
- Supabase の無料プランは、ログを残す期間が短い（約1日）ので、気になったときにすぐ見るようにします。
