const PREFIX = '__period:'
const DEFERRED_PREFIX = '__include_deferred:'
export const DEFERRED_BUDGET_KEY = '__include_deferred_all'

export function makeBudgetPeriodKey(baseKey, mode, periodId) {
  return `${PREFIX}${mode}:${periodId}:${encodeURIComponent(baseKey)}`
}

export function resolveBudgetPeriod(allBudgets, mode, periodId) {
  const resolved = {}
  for (const [key, amount] of Object.entries(allBudgets || {})) {
    if (!key.startsWith(PREFIX)) resolved[key] = amount
  }
  const prefix = `${PREFIX}${mode}:${periodId}:`
  for (const [key, amount] of Object.entries(allBudgets || {})) {
    if (key.startsWith(prefix)) resolved[decodeURIComponent(key.slice(prefix.length))] = amount
  }
  return resolved
}

export function resolveDeferredBudgetMode(budgets) {
  if (DEFERRED_BUDGET_KEY in (budgets || {})) {
    return budgets[DEFERRED_BUDGET_KEY] === 1
  }
  // 以前のカテゴリ別設定がある場合は、初回だけその選択を引き継ぐ
  return Object.entries(budgets || {}).some(([key, value]) =>
    key.startsWith(DEFERRED_PREFIX) && value === 1
  )
}

export function calculateCashBudgetSpending(transactions, categories, manualSpents = {}, includeDeferred = false) {
  const categorySpending = {}
  let actualTotal = 0
  for (const transaction of transactions || []) {
    const isCashExpense = transaction.type === 'expense'
    const isIncludedDeferred = ['credit', 'deferred'].includes(transaction.type)
      && includeDeferred
    if (!isCashExpense && !isIncludedDeferred) continue
    actualTotal += Number(transaction.amount) || 0
    if (transaction.category) {
      categorySpending[transaction.category] = (categorySpending[transaction.category] || 0) + (Number(transaction.amount) || 0)
    }
  }
  const manualAdjustment = (categories || []).reduce((sum, category) => {
    if (!(category.name in manualSpents)) return sum
    return sum + (Number(manualSpents[category.name]) || 0) - (categorySpending[category.name] || 0)
  }, 0)
  return { categorySpending, totalSpent: actualTotal + manualAdjustment }
}
