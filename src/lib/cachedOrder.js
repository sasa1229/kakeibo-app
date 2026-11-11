// スマホ内の控えは並び順が保証されないので、画面に出す前に並べ直す

// 並び替えの順（sort_order → 作った順）
export function byManualOrder(rows) {
  return [...(rows || [])].sort((a, b) =>
    (a.sort_order ?? 99) - (b.sort_order ?? 99) || String(a.created_at || '').localeCompare(String(b.created_at || '')))
}

// 新しい明細が上（日付 → 記録した日時）
export function byNewest(rows) {
  return [...(rows || [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')))
}
