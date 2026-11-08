-- フレンド機能の完全削除
-- 画面からフレンド機能を削除したため、他人のデータを読める権限と、関連テーブルを削除する。
-- progress_ で始まるテーブルは、このアプリから使われていないが別用途の可能性があるため残す。
-- CASCADE は使わない（想定外の依存があれば失敗させる）。

-- 友達が明細・貯金目標を読める権限
drop policy if exists "transactions_friends_read" on public.transactions;
drop policy if exists "goals_friends_read" on public.goals;

-- 誰でも全員のプロフィールを読める権限（自分の分は profiles_write_own で読み書きできる）
drop policy if exists "profiles_read_all" on public.profiles;
drop policy if exists "profiles_select" on public.profiles;

-- 関連テーブル
drop table public.challenges;
drop table public.friend_comments;
drop table public.friend_reactions;
drop table public.friend_requests;
drop table public.invite_tokens;
drop table public.friendships;
