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

// 似た言葉ならイベントの貯金として数える（スペースを除き、2文字ずつ照らし合わせる）
function fuzzyMatch(memo, keyword) {
  if (!memo || !keyword) return false
  const m = memo.toLowerCase().replace(/\s/g, '')
  const k = keyword.toLowerCase().replace(/\s/g, '')
  if (m.includes(k)) return true
  for (let i = 0; i <= k.length - 2; i++) {
    if (m.includes(k.slice(i, i + 2))) return true
  }
  return false
}

// 目標・イベントの今の貯金額。目標は紐づけのない古い貯金をカテゴリで、イベントはメモの言葉で数える
export function goalCurrentAmount(goal, transactions) {
  if (!goal.is_event) return estimateGoalSaved(goal, transactions)
  const savings = (transactions || []).filter(transaction => transaction.type === 'saving')
  const linked = savings.filter(transaction => transaction.goal_id === goal.id).reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
  const byMemo = savings
    .filter(transaction => !transaction.goal_id && fuzzyMatch(transaction.memo || '', goal.keyword))
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
  return linked + byMemo - goalWithdrawn(transactions, goal.id)
}

// 累計貯金：貯金の合計 − 貯金から直接使った支出
export function totalGoalSavings(transactions) {
  const list = transactions || []
  return list.filter(transaction => transaction.type === 'saving').reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
    - list.filter(transaction => transaction.type === 'expense' && transaction.goal_id).reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
}

// 今の目標の金額：口座を選んでいればその口座の残高、選んでいなければ手で入れた金額
export function goalAmount(goal, assets) {
  if (goal?.asset_id) {
    const asset = (assets || []).find(item => item.id === goal.asset_id)
    if (asset) return Number(asset.balance) || 0
  }
  return Number(goal?.manual_amount) || 0
}

// その月の「貯金」：貯金目標に選んだ口座へ振替したお金 ＋ 以前の「貯金」記録
// （transactions はその月の明細だけを渡す）
export function monthSavings(transactions, goals) {
  const goalAssetIds = new Set((goals || []).map(goal => goal.asset_id).filter(Boolean))
  return (transactions || [])
    .filter(t => t.type === 'saving' || (t.type === 'transfer_in' && goalAssetIds.has(t.asset_id)))
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
}
