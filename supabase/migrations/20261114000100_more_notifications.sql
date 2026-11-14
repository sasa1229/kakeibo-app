-- 記録のリマインド・予算の通知・週1回の振り返り
-- 通知の送信は push-notify（1時間ごとの定期実行）が行う。新しい通知ははじめ OFF

alter table public.notification_settings
  add column if not exists record_reminder_enabled boolean not null default false,
  add column if not exists record_reminder_hour smallint not null default 21,
  add column if not exists budget_alert_enabled boolean not null default false,
  add column if not exists weekly_review_enabled boolean not null default false;

alter table public.notification_settings
  drop constraint if exists notification_settings_record_reminder_hour_check;
alter table public.notification_settings
  add constraint notification_settings_record_reminder_hour_check check (record_reminder_hour between 0 and 23);

-- 予算の期間（カレンダー月／給料日サイクル）。サーバーで予算の通知を計算するために保存する
alter table public.profiles
  add column if not exists budget_mode text not null default 'calendar';

alter table public.profiles
  drop constraint if exists profiles_budget_mode_check;
alter table public.profiles
  add constraint profiles_budget_mode_check check (budget_mode in ('calendar', 'cycle'));
