export function getAssetBalanceDelta(transaction) {
  if (transaction.type === 'adjustment') return transaction.amount // 残高調整は、増えた分がプラス・減った分がマイナスの金額で入っている
  if (transaction.type === 'income' || transaction.type === 'transfer_in') return transaction.amount
  if (transaction.type === 'expense' || transaction.type === 'payment' || transaction.type === 'transfer_out') return -transaction.amount
  return 0
}

export function calculateAssetMonthlyFlow(transactions, monthKey) {
  const current = transactions.filter(t =>
    t.asset_id && t.date?.startsWith(monthKey) && !['transfer_out', 'transfer_in'].includes(t.type)
  )
  return {
    income: current.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0),
    expense: current.filter(t => ['expense', 'payment'].includes(t.type)).reduce((sum, t) => sum + t.amount, 0),
  }
}
