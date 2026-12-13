-- 確認待ち（メールから検出した支払い）のお知らせ。毎日19時に、確認が必要なものがあるときだけ通知する。
-- 送信は push-notify（1時間ごとの定期実行）が行う。新しい通知ははじめ OFF（設定画面でONにする）
alter table public.notification_settings
  add column if not exists pending_email_enabled boolean not null default false;
