// カードの請求月（引き落とし月）を、利用日・締め日・引き落とし日から求める。
//   締め日が未設定：従来どおり「利用月の翌月」
//   締め日あり：利用日が締め日以前ならその月の締め、過ぎていれば翌月の締め。
//     引き落とし日が締め日より後なら締めと同じ月、以前なら翌月の引き落とし（例：15日締め・翌月10日払い）
//   締め日31（末日）は、その月の月末として扱う
export function billingMonthFor(dateStr, closingDay, billingDay) {
  const [year, month, day] = String(dateStr).split('-').map(Number)
  const closing = Number(closingDay)
  const billing = Number(billingDay)
  let offset
  if (!closing || !billing) {
    offset = 1
  } else {
    const lastDay = new Date(year, month, 0).getDate()
    const effectiveClosing = Math.min(closing, lastDay)
    const closingOffset = day <= effectiveClosing ? 0 : 1
    offset = closingOffset + (billing > closing ? 0 : 1)
  }
  const date = new Date(year, month - 1 + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
