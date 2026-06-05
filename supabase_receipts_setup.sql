-- 1. receiptsカラムをtransactionsテーブルに追加
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS receipt_url text;

-- 2. receiptsバケットを作成（publicに設定）
INSERT INTO storage.buckets (id, name, public)
VALUES ('receipts', 'receipts', true)
ON CONFLICT (id) DO NOTHING;

-- 3. ストレージのRLSポリシー（ユーザーは自分のフォルダのみ操作可能）
CREATE POLICY "receipts_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'receipts'
  AND auth.uid()::text = split_part(name, '/', 1)
);

CREATE POLICY "receipts_update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'receipts'
  AND auth.uid()::text = split_part(name, '/', 1)
);

CREATE POLICY "receipts_delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'receipts'
  AND auth.uid()::text = split_part(name, '/', 1)
);

CREATE POLICY "receipts_select" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'receipts'
  AND auth.uid()::text = split_part(name, '/', 1)
);
