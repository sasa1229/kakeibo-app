-- メール候補に、メール固有のID（Gmailのメッセージ）を持たせ、同じメールが二重に入らないようにする。
-- Apps Script の再実行・複数トリガー・古いスクリプトとの併用で同じメールが届いても、1件目だけが保存される。
-- IDを送ってこない送信元（Parseurなど）は null のままで、従来どおり。
alter table public.email_payment_candidates
  add column if not exists message_id text;

create unique index if not exists email_payment_candidates_message_id_key
  on public.email_payment_candidates (user_id, message_id)
  where message_id is not null;
