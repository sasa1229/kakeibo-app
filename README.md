# 家計簿アプリ（MY KAKEIBO）

スマホで毎日つけ続けられることを目指した、手入力の家計簿アプリです。
「買う前に、このカテゴリはあといくら使えるか」をすぐ確かめられることと、クレジットカード払い・立替を含めて正しく記録できることを大事にしています。

React・Vite・Supabase で作った PWA（ホーム画面に追加して使うウェブアプリ）です。

- 本番: https://kakeibo-app-umber-three.vercel.app
- デモ: ログイン画面の「**デモで試す**」から、見本データ入りのアカウントで自由に触れます（データは毎朝4時にもとに戻ります）

## 主な機能

**記録する**
- 支出・収入・振替を1つの画面で。クレジットカードや後払いは「支払い方法」でカードを選ぶだけで、請求月と引き落とし口座が自動で入る
- 入力を速くする工夫：よく使う入力をワンタップ、カテゴリ・支払い方法はよく使う順に横1列、メモは過去のメモから候補、メモの言葉からカテゴリを自動選択（自動分類ルール）
- 日付は「‹ ›」で1日ずつ、レシート画像からの自動入力、他アプリ（マネーフォワード ME・Zaim）からの CSV 取り込み
- 立替・割り勘：まとめて払った相手の分を「立替中」で管理し、支出には自分の分だけを計上
- 貯金目標：どの口座で貯めるかを選ぶと、その口座の残高で「目標まであといくら・月々の目安」が分かる（貯金は振替で口座へ移すだけ）
- サブスク・固定費は月初に自動で記録

**見る・管理する**
- ホーム：予算の残りと、カテゴリごとの残り（使った割合のバー付き。超えたもの・残りが少ないものが上）、カードの請求（今月・来月）
- 予算：カテゴリ予算、使えるお金の設定（手元・収入・カード支払い・先取り貯金・カード上限）、カレンダー月／給料日サイクル
- 明細（検索・絞り込み・CSV 出力）、カレンダー、分析、資産と貯金目標
- カードの請求をまとめて支払い済みにし、引き落とし口座の残高に反映

**知らせる（スマホ通知）**
- カード引き落としの前日などに、金額と口座残高
- 記録のリマインド（その日まだ記録していなければ、選んだ時間に）
- 予算の通知（カテゴリの予算を8割使った・超えたとき）
- 週1回の振り返り（日曜の夜に、今週の支出と気を付けたいカテゴリ）

**そのほか**
- ログイン：メールとパスワード、GitHub、Google（今のアカウントに Google をあとから連携できる）
- ダークモード、テーマカラー、スマホで押しやすいボタン（最低 44px）、下に引っ張って更新
- オフラインでも前回の内容を表示
- ポートフォリオ用のデモ：メールとパスワードはサーバー（Edge Function の秘密）にだけ置き、ブラウザにはログインした状態だけを渡す。デモのデータ・パスワード・連携は毎朝 DB 関数でもとに戻す

## 工夫した点

- **残高がずれない**：お金を動かす処理（記録・振替・カード支払い・立替の受け取り・貯金の引き出し）は、Supabase の DB 関数の中で1つのトランザクションとして実行します。オフライン中は、残高の不整合を防ぐためにこれらを実行しません（[オフライン同期仕様](docs/OFFLINE_SYNC.md)）。
- **他の人のデータは読めない**：すべてのテーブルに RLS（行レベルセキュリティ）を設定し、pgTAP の DB テストで確かめています。
- **すぐ表示する**：画面を開いた直後はスマホ内の控え（IndexedDB）を表示し、裏で最新の内容に入れ替えます。控えは全列・全行を読んだときだけ更新し、一部だけ読んだ結果で壊れないようにしています。
- **通知はサーバーで判定**：pg_cron が1時間ごとに Edge Function を呼び、利用者ごとの設定時間・予算の状況から通知を送ります。同じ通知は送信ログで1回に抑えます。判定は依存のない関数に分け、Node のテストで確かめています。
- **入力の手間を減らす**：家計簿が続かない一番の理由は「記録が面倒」なので、よく使う順の並び替え、メモの候補、自動分類ルールで、タップ数を減らしています。

## 使用技術

- React 19 / Vite 8 / React Router 7
- Supabase（Auth、PostgreSQL、RLS、RPC、Storage、Edge Functions、pg_cron）
- Dexie / IndexedDB（オフラインの控え）
- Web Push（VAPID）
- Recharts
- vite-plugin-pwa
- テスト：Node のテストランナー（node --test）、pgTAP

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
npm test
npm run build
```

`npm test` は `tests/` のテスト（予算・オフライン・サブスク・CSV・通知・立替・貯金・よく使う入力など）をすべて実行します。ひとつずつ実行するときは `npm run test:budget` のように `test:` から始まるコマンドを使います。

DB のテスト（Docker 内のローカル Supabase を使います。本番データは変更しません）：

```powershell
npm run test:db
npm run test:db:subscriptions
npm run test:db:advances
npm run test:db:goal-withdrawal
```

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

スマホ通知用のFunction（`push-notify`）の配備、VAPID鍵、1時間ごとの定期実行の設定は[スマホ通知の設定手順](docs/PUSH_NOTIFICATIONS.md)を参照してください。

Google ログインは、Google Cloud で OAuth クライアントを作り、Supabase の Authentication → Providers → Google に設定します。今のアカウントへの連携には「Allow manual linking」を ON にします。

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
