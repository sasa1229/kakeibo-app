// クレカ・後払いの明細は減額・返金（ポイント利用や返品返金など）でマイナス金額になることがある。
// マイナスのまま「-」符号を付けると「-¥-500」のような二重マイナス表示になるため、
// 判定や符号計算はこのヘルパーに集約する（表示側の符号・色分けは各画面の既存ロジックのまま）。
export const POINT_DISCOUNT_CATEGORY = 'ポイント利用'

export function isDiscountTx(t) {
  return (t?.type === 'credit' || t?.type === 'deferred') && Number(t?.amount) < 0
}

export function signedCardAmount(amount, { isCard = false, isDiscount = false } = {}) {
  const abs = Math.abs(parseInt(amount, 10) || 0)
  return isCard && isDiscount ? -abs : abs
}

// 減額・返金モード時（または既存の「ポイント利用」明細を編集中）は、
// 通常の支出カテゴリに加えて「ポイント利用」も選べるように先頭へ補う。
export function withDiscountCategory(categories, { includePointCategory = false, selectedCategory = '', color = '#15803d' } = {}) {
  const list = categories || []
  const needsPoint = includePointCategory || selectedCategory === POINT_DISCOUNT_CATEGORY
  if (!needsPoint || list.some(c => c.name === POINT_DISCOUNT_CATEGORY)) return list
  return [{ id: '__point_discount__', name: POINT_DISCOUNT_CATEGORY, color, icon: null }, ...list]
}
