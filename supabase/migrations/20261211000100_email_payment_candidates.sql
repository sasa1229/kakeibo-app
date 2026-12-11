-- メールからのクレカ利用お知らせを取り込むための仕組み。
-- Gmail側で「カード会社からのメール」を外部の受信サービス（Parseurなど）へ自動転送し、
-- そのサービスのWebhookから Edge Function（email-webhook）が呼ばれて、ここに「確認待ち」として保存する。
-- 残高・明細（transactions）には一切触れない。確認して記録するまでは、ただのメモ置き場。

create table public.email_payment_candidates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',
  raw_from text,
  raw_subject text,
  raw_body text,
  suspected_card_name text,
  suspected_amount integer,
  suspected_date date,
  created_at timestamptz not null default now()
);

alter table public.email_payment_candidates
  add constraint email_payment_candidates_status_check check (status in ('pending', 'confirmed', 'dismissed'));

create index email_payment_candidates_user_id_idx on public.email_payment_candidates (user_id, status);

alter table public.email_payment_candidates enable row level security;

create policy "users can manage own email_payment_candidates" on public.email_payment_candidates
  using (auth.uid() = user_id);

grant all on table public.email_payment_candidates to anon;
grant all on table public.email_payment_candidates to authenticated;
grant all on table public.email_payment_candidates to service_role;

-- 受信用の個人URL（/functions/v1/email-webhook?token=...）を見分けるためのトークン。
-- 発行・再発行は設定画面から（profiles は自分の分だけ読み書きできる既存ポリシーに乗る）
alter table public.profiles
  add column if not exists email_import_token text unique;
