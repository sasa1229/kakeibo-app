// 立替（まとめて払って、相手の分をあとでもらう）の計算。
// 取引の amount は払った全額、advance_amount はそのうち相手の分。
// 残高・カード請求は全額で動き、支出の集計では自分の分（spendAmount）だけを数える。

export const MIN_PEOPLE = 2
export const MAX_PEOPLE = 10

// 自分の支出として数える金額（全額 − 相手の分）
export function spendAmount(transaction) {
  const total = Number(transaction?.amount) || 0
  const advance = Number(transaction?.advance_amount) || 0
  return advance > 0 && total > 0 ? Math.max(0, total - advance) : total
}

// 人数で均等に割る。端数は自分が持つ（相手の分は四捨五入）
export function splitEqually(total, people) {
  const amount = Math.max(0, Math.round(Number(total) || 0))
  const count = Math.min(MAX_PEOPLE, Math.max(MIN_PEOPLE, Math.round(Number(people) || MIN_PEOPLE)))
  const others = Math.round(amount * (count - 1) / count)
  return { others, own: amount - others, people: count }
}

// 相手の分の入力を確定する。mode: 'equal'（人数で割る）| 'amount'（金額を直接入力）
export function resolveAdvance({ mode, total, people, amount }) {
  const totalAmount = Math.round(Number(total) || 0)
  if (totalAmount <= 0) return { others: 0, own: 0, error: '先に金額を入力してください' }
  if (mode === 'equal') {
    const split = splitEqually(totalAmount, people)
    return { others: split.others, own: split.own, error: null }
  }
  const others = Math.round(Number(amount) || 0)
  if (others <= 0) return { others: 0, own: totalAmount, error: '相手の分の金額を入力してください' }
  if (others > totalAmount) return { others, own: 0, error: '相手の分が、払った金額を超えています' }
  return { others, own: totalAmount - others, error: null }
}

export function receivedTotal(receipts, transactionId) {
  return (receipts || [])
    .filter(receipt => receipt.transaction_id === transactionId)
    .reduce((sum, receipt) => sum + (Number(receipt.amount) || 0), 0)
}

// まだもらっていない立替の一覧（新しい順）と合計
export function pendingAdvances(transactions, receipts) {
  const items = []
  for (const transaction of transactions || []) {
    const advance = Number(transaction.advance_amount) || 0
    if (advance <= 0) continue
    const received = receivedTotal(receipts, transaction.id)
    const remaining = advance - received
    if (remaining > 0) items.push({ transaction, advance, received, remaining })
  }
  items.sort((a, b) => String(b.transaction.date).localeCompare(String(a.transaction.date)))
  return { items, total: items.reduce((sum, item) => sum + item.remaining, 0) }
}

// 相手ごとの未回収額
export function pendingByPerson(items) {
  const totals = new Map()
  for (const item of items) {
    const person = item.transaction.advance_person || '（名前なし）'
    totals.set(person, (totals.get(person) || 0) + item.remaining)
  }
  return [...totals.entries()].map(([person, amount]) => ({ person, amount })).sort((a, b) => b.amount - a.amount)
}
