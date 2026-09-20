// 貯金目標の貯金額まわりの計算。
// 貯金額 = 「貯金」の取引の合計（引き出しはマイナス金額）− 貯金から直接使った支出（目標に紐づいた支出）。

// 貯金から直接使った金額（貯金のある口座から出た、目標に紐づいた支出）
export function goalWithdrawn(transactions, goalId) {
  return (transactions || [])
    .filter(transaction => transaction.type === 'expense' && transaction.goal_id === goalId)
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
}

// 入力画面などで使う見積もり。目標に紐づいた貯金と、紐づけのない古い貯金（カテゴリが目標名）を数える
export function estimateGoalSaved(goal, transactions) {
  const deposits = (transactions || [])
    .filter(transaction => transaction.type === 'saving')
    .filter(transaction => (transaction.goal_id
      ? transaction.goal_id === goal.id
      : transaction.category === (goal.keyword || goal.label)))
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
  return deposits - goalWithdrawn(transactions, goal.id)
}
