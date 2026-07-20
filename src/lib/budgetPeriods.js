const PREFIX = '__period:'
const DEFERRED_PREFIX = '__include_deferred:'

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

export function deferredBudgetKey(categoryName) {
  return `${DEFERRED_PREFIX}${categoryName}`
}

export function calculateCashBudgetSpending(transactions, categories, manualSpents = {}, includeDeferredByCategory = {}) {
  const categorySpending = {}
  let actualTotal = 0
  for (const transaction of transactions || []) {
    const isCashExpense = transaction.type === 'expense'
    const isIncludedDeferred = ['credit', 'deferred'].includes(transaction.type)
      && includeDeferredByCategory[transaction.category] === true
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
