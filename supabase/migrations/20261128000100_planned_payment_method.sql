-- 今後の支払い予定に「支払い方法」を足す。追加画面と同じ書き方で、
-- 'a:<口座id>'（口座・財布から払う）か 'c:<カード名>'（カード・後払い）を入れる。空なら未選択。
-- カードの時は、買った月の翌月の引き落とし日を「支払日」として画面に出す（保存はしない）。
alter table public.planned_payments add column if not exists pay_method text;
