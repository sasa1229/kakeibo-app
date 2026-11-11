import { spendAmount } from './advances.js'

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
    actualTotal += spendAmount(transaction)
    if (transaction.category) {
      categorySpending[transaction.category] = (categorySpending[transaction.category] || 0) + spendAmount(transaction)
    }
  }
  const manualAdjustment = (categories || []).reduce((sum, category) => {
    if (!(category.name in manualSpents)) return sum
    const manualValue = Number(manualSpents[category.name]) || 0
    const diff = manualValue - (categorySpending[category.name] || 0)
    categorySpending[category.name] = manualValue
    return sum + diff
  }, 0)
  return { categorySpending, totalSpent: actualTotal + manualAdjustment }
}

// 月初の見通し：手元＋収入からクレカ支払いと貯金を引いた額に、今月のクレカ上限を足して「使えるお金」とする
export function calculateSimpleBudgetPlan({ handAmount = 0, income = 0, cardPaymentDue = 0, savingTarget = 0, creditLimit = 0, categoryBudgetTotal = 0 }) {
  const safe = value => Math.max(0, Number(value) || 0)
  const cashUsable = safe(handAmount) + safe(income) - safe(cardPaymentDue) - safe(savingTarget)
  const usableMoney = cashUsable + safe(creditLimit)
  return { cashUsable, usableMoney, unallocated: usableMoney - safe(categoryBudgetTotal) }
}
