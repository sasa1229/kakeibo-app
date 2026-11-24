-- due_dateとdue_monthのどちらかは必ず入っている前提で、カレンダー・明細の表示が
-- 日付／月のどちらかを探している。両方nullな行が紛れ込むと、一覧には出るのに
-- カレンダー・明細のどちらにも出ない不整合な状態になるため、DB側でも防ぐ。

alter table public.planned_payments
  add constraint planned_payments_due_check check (due_date is not null or due_month is not null);
