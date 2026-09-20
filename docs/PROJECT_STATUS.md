# プロジェクト状況

最終更新日：2026年7月19日

## 概要

家計簿アプリの主要機能は実装済みです。Supabaseの設計保存、秘密情報のサーバー移動、お金のDBトランザクション化、自動テスト、オフライン同期の安全対策まで完了しています。

## 完了済み

### Supabase

- publicスキーマ、RLS、RPCをマイグレーションとして保存
- ロール定義を`supabase/roles.sql`へ保存
- レシートStorage設定をマイグレーション化
- Supabase CLIのプロジェクトリンク
- ローカルSupabase開発環境の構築

### お金の処理

- 通常収支の追加・編集・削除をDBトランザクション化
- 資産間振替をDBトランザクション化
- カード・後払いの支払いと取消をDBトランザクション化
- RPC成功後の資産・明細キャッシュ破棄
- 支出先資産を変更した際の残高表示問題を修正

### レシート読取

- Anthropic APIの直接呼び出しをフロントエンドから削除
- `scan-receipt` Edge Functionを作成・配備
- APIキーをSupabase Secretsへ移動
- 認証、画像形式、画像サイズ、応答内容を検証

### 品質

- ESLintが成功する状態へ整理
- 本番用Viteビルド成功
- Supabase DB lint成功
- お金のDBテスト32項目を追加し、全件成功
- オフライン同期ポリシーテスト3項目を追加し、全件成功
- PWAのアプリ名、バージョン、manifest、アイコン、テーマ色を統一
- アプリ情報を`package.json`からmanifestと画面へ反映
- 予算合計から後払いを分離し、手動実績をサマリーへ反映
- カレンダー月・給料日サイクルごとの期間別予算保存に対応
- クレカ・後払いをカード名で集計し、支払方法別表示を修正
- 予算保存エラー、削除済み資産、期間最終日の判定を修正
- 予算ロジックテスト4項目を追加し、全件成功

### オフライン同期

- お金の操作をオフライン同期対象から除外
- 設定系データだけを同期待ちに保存
- 同期処理の多重起動を防止
- ログインユーザーが異なるキューを拒否
- 失敗した操作、失敗理由、再試行回数を保持
- 一部失敗を同期完了と表示しないよう修正
- オンライン起動時に残存キューを再試行
- 仕様を`docs/OFFLINE_SYNC.md`へ保存

### 2026年9月の追加機能

- サブスク・定期支出の一覧化（月あたり・年間の合計）。支払日をなくし、対象月に入ったら1日付で自動記録（DB関数 `apply_due_recurring`、ホーム表示時とサブスク登録時に実行）
- ホームに「1日あたりの目安」と期間末の着地見込み（固定費を除いた変動費のペースで判定）
- カード引き落とし日のスマホ通知（Web Push、日数は設定で変更）。手順は `docs/PUSH_NOTIFICATIONS.md`
- CSVインポート（マネーフォワードME・Zaim・汎用）。カテゴリ対応づけと重複除外つき。残高は変更しない
- 自動分類ルール（`/rules`）。メモに言葉を含む明細のカテゴリを自動選択。上のルールが優先。追加画面・レシート読み取り・CSVインポート・過去明細への一括適用・おすすめルール提案に対応。テーブル `categorization_rules`（マイグレーション `20260920000100`）
- 立替・割り勘（`/advances`）。取引の `advance_amount`（相手の分）と受け取り記録 `advance_receipts`。残高・カード請求は全額のまま、支出の集計だけ自分の分（`spendAmount`）にする。受け取りは一部だけでも、取り消しでも残高が正しく動く。マイグレーション `20260921000100`
- 追加テスト：`test:recurring`・`test:csv`・`test:reminders`、DBテスト `test:db:subscriptions`・`test:db:advances`

**本番反映前の必須作業**：マイグレーション `20260919000100_subscriptions_and_push.sql` の適用、`push-notify` の配備、VAPID鍵・Cronの設定（`docs/PUSH_NOTIFICATIONS.md`）。

## 自動検査

| 検査 | コマンド | 現在の結果 |
|---|---|---|
| 静的チェック | `npm run lint` | 成功 |
| 予算計算・期間分離 | `npm run test:budget` | 14件成功 |
| オフライン方針 | `npm run test:offline` | 3件成功 |
| お金のDB処理 | `npm run test:db` | 32件成功 |
| 定期支出の対象月 | `npm run test:recurring` | 6件成功 |
| CSV取り込み | `npm run test:csv` | 10件成功 |
| 自動分類ルール | `npm run test:rules` | 9件成功 |
| 立替の計算 | `npm run test:advances` | 8件成功 |
| カード通知判定 | `npm run test:reminders` | 11件成功 |
| 本番ビルド | `npm run build` | 成功 |

DBテストはローカルSupabaseで実行し、テストデータをロールバックします。

## 現在の重要仕様

- 残高の正本はSupabaseとする。
- 収支、残高、振替、カード支払いはオンライン時のみ操作可能とする。
- お金の変更は専用RPCで明細と残高を一括更新する。
- オフラインキャッシュは閲覧用とし、お金の操作を再現するキューには使わない。
- 同期失敗は自動削除せず、再接続または次回起動時に再試行する。

## 残っている作業

優先順は以下です。

1. 実機でオフライン・再接続・PWA更新を手動確認する。
2. オフライン対象外操作のエラーを、各画面で分かりやすい案内として表示する。
3. Edge Functionの失敗率と外部API利用量を確認できる運用ログを整える。
4. React Compilerを採用する場合は、現在除外しているCompiler専用Lint規則へ段階的に対応する。
5. CIでlint、テスト、ビルドを自動実行する。

## 注意事項

- `.env`と`.env.local`は秘密情報を含むためGitへ追加しない。
- `ANTHROPIC_API_KEY`はSupabase Secretsだけで管理する。
- DB変更は必ず新しいマイグレーションに保存し、`db push --dry-run`後に適用する。
- 本番DBへ直接テストデータを作らない。`npm run test:db`を使用する。
- `db push`後に表示されるpg-delta証明書キャッシュ警告は、マイグレーション適用結果と分けて確認する。

## 次回作業の開始手順

```powershell
cd C:\Users\s_ikeuchi\Documents\Codex\2026-07-16\mam\kakeibo-app
npx supabase status
npm run test:offline
npm run test:db
npm run lint
npm run build
```

すべて成功することを確認してから変更を開始します。
