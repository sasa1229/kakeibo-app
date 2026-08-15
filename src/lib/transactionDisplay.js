// クレカ・後払いの明細はポイント利用でマイナス金額になることがある。
// マイナスのまま「-」符号を付けると「-¥-500」のような二重マイナス表示になるため、
// 判定はこのヘルパーに集約する（表示側の符号・色分けは各画面の既存ロジックのまま）。
export function isDiscountTx(t) {
  return (t.type === 'credit' || t.type === 'deferred') && t.amount < 0
}
