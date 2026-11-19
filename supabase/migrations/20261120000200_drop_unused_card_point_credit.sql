-- create_card_point_credit は一度もフロントエンドから呼ばれていない死んだ関数だった
-- （ポイント充当は、既存の「マイナス金額のクレカ/後払い明細」方式を引き続き使う。
-- process_card_payment・undo_card_payment は card_credit 種別にも対応したまま変更しないため、
-- 将来card_creditを使う場合はこの関数を作り直せばよい）。

drop function if exists public.create_card_point_credit(numeric, date, text, text, uuid, text);
