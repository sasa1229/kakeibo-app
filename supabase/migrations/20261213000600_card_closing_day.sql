-- カード・後払いの締め日（1〜31。31は月末）。未設定(null)なら、請求月は従来どおり「利用月の翌月」
alter table public.payment_services
  add column if not exists closing_day smallint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payment_services_closing_day_check') then
    alter table public.payment_services
      add constraint payment_services_closing_day_check check (closing_day is null or closing_day between 1 and 31);
  end if;
end $$;
