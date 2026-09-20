# 家計簿アプリ

React、Vite、Supabaseで作られたPWA対応の家計簿アプリです。収支・資産・予算・目標・クレジットカード支払いをまとめて管理できます。

## 主な機能

- 収入・支出・振替・後払いの登録
- 明細の一覧、編集、削除、CSV出力
- 資産残高と推移の管理
- 月間予算、カレンダー、分析、貯金目標
- サブスク・定期支出の一覧と月初の自動記録（支払日の入力は不要）
- クレジットカード支払いと、引き落とし日前のスマホ通知（[設定手順](docs/PUSH_NOTIFICATIONS.md)）
- ホームの「1日あたりの目安」と期間末の着地見込み
- 他アプリ（マネーフォワードME・Zaim）からのCSVインポート
- 立替・割り勘（まとめて払った相手の分を「立替中」で管理し、もらったらワンタップで記録。支出には自分の分だけを計上）
- 貯金の引き出し（口座・財布に戻す／貯金から直接使った）。貯金ページの「貯金から出す」または追加画面の「貯金から出す」から
- 自動分類ルール（メモの言葉からカテゴリを自動選択。レシート読み取り・CSVインポート・過去明細への一括適用にも対応）
- レシート画像からの自動入力
- フレンド、招待、進捗共有
- ダークモード、テーマカラー、PWAインストール
- 閲覧用オフラインキャッシュと設定系データの再同期

お金を動かす処理はSupabaseのDBトランザクションで実行します。オフライン時は残高の不整合を防ぐため、収支・振替・カード支払いを実行できません。詳しくは[オフライン同期仕様](docs/OFFLINE_SYNC.md)を参照してください。

## 使用技術

- React 19
- Vite 8
- Supabase（Auth、PostgreSQL、Storage、Edge Functions）
- Dexie / IndexedDB
- Recharts
- vite-plugin-pwa
- pgTAP

## 必要なもの

- Node.js 20以降
- npm
- Docker Desktop（ローカルDBとDBテストで使用）
- Supabase CLI（`npx`経由で実行可能）
- Supabaseプロジェクト

## 初期設定

1. 依存パッケージをインストールします。

   ```powershell
   npm install
   ```

2. `.env.example`を`.env.local`へコピーし、Supabaseの値を設定します。

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Supabaseへログインしてプロジェクトをリンクします。

   ```powershell
   npx supabase login
   npx supabase link --project-ref <PROJECT_REF>
   ```

4. ローカルSupabaseを起動します。

   ```powershell
   npx supabase start
   ```

## 開発

```powershell
npm run dev
```

本番用ビルド：

```powershell
npm run build
```

## 検査

```powershell
npm run lint
npm run test:budget
npm run test:offline
npm run test:recurring
npm run test:csv
npm run test:reminders
npm run test:db
npm run test:db:subscriptions
npm run build
```

`test:db`はDocker内のローカルSupabaseを使用します。本番データは変更しません。

## Supabaseの反映

反映予定のマイグレーションを確認してから適用します。

```powershell
npx supabase db push --dry-run
npx supabase db push
```

レシート読取Functionを配備します。

```powershell
npx supabase secrets set ANTHROPIC_API_KEY=<API_KEY>
npx supabase functions deploy scan-receipt
```

スマホ通知用のFunction（`push-notify`）の配備とVAPID鍵の設定は[スマホ通知の設定手順](docs/PUSH_NOTIFICATIONS.md)を参照してください。

APIキーをフロントエンドの環境変数へ保存しないでください。

## ディレクトリ

```text
src/                    Reactアプリ
src/lib/                Supabase、オフライン同期、共通処理
src/pages/              各画面
supabase/migrations/    DBスキーマ、RLS、RPC
supabase/functions/     Edge Functions
supabase/tests/         DBトランザクションテスト
tests/                  JavaScriptテスト
docs/                   設計・運用資料
```

## 現在の状況

[PROJECT_STATUS.md](docs/PROJECT_STATUS.md)を参照してください。
