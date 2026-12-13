-- メール候補に「種別」を追加：クレカ利用・クレカ請求額・銀行入金・銀行出金。
-- 銀行の入金メールのように金額が書かれていないものもあるため、金額は空のままでも保存できる（もとから nullable）。
alter table public.email_payment_candidates
  add column if not exists kind text not null default 'card_usage',
  add column if not exists suspected_label text,
  add column if not exists due_date date;

alter table public.email_payment_candidates
  drop constraint if exists email_payment_candidates_kind_check;
alter table public.email_payment_candidates
  add constraint email_payment_candidates_kind_check
  check (kind in ('card_usage', 'card_billing', 'bank_deposit', 'bank_withdrawal'));
