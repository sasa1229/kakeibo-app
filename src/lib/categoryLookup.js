// 明細のカテゴリ名から、カテゴリ（色・アイコン）を探す。
// 全角/半角・前後の空白の違いがあっても同じカテゴリとみなす（色が灰色にならないように）
export function normalizeCategoryName(name) {
  return String(name ?? '').normalize('NFKC').trim()
}

export function findCategory(categories, name) {
  if (!name) return null
  const exact = (categories || []).find(category => category.name === name)
  if (exact) return exact
  const key = normalizeCategoryName(name)
  return (categories || []).find(category => normalizeCategoryName(category.name) === key) || null
}
