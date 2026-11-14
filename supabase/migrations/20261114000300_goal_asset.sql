-- 貯金目標は「どの口座で貯めるか」を選び、目標の金額はその口座の残高にする。
-- 口座を選ばない目標は、金額を手で入れる（manual_amount）。
-- 1つの口座を2つ以上の目標で使うと残高を二重に数えるので、同じ人の中では1口座1目標まで

alter table public.goals
  add column if not exists asset_id uuid references public.assets(id) on delete set null,
  add column if not exists manual_amount bigint;

create unique index if not exists goals_user_asset_unique
  on public.goals (user_id, asset_id) where asset_id is not null;
