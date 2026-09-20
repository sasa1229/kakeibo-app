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

export function calculateSimpleBudgetPlan({ income = 0, savingTarget = 0, cashSpent = 0, creditSpent = 0, cardPaymentDue = 0 }) {
  const safeIncome = Math.max(0, Number(income) || 0)
  const safeSaving = Math.max(0, Number(savingTarget) || 0)
  const safeCash = Math.max(0, Number(cashSpent) || 0)
  const safeCredit = Math.max(0, Number(creditSpent) || 0)
  const safeCardPayment = Math.max(0, Number(cardPaymentDue) || 0)
  const usableMoney = Math.max(0, safeIncome - safeSaving)
  const dailyLifeMoney = usableMoney - safeCardPayment
  const totalSpent = safeCash + safeCredit
  return {
    usableMoney,
    dailyLifeMoney,
    cardPaymentDue: safeCardPayment,
    totalSpent,
    remainingMoney: dailyLifeMoney - safeCash,
    cashRate: totalSpent > 0 ? Math.round(safeCash / totalSpent * 100) : 0,
  }
}

export function calculateSafeToSpend(accountBalance, budgetRemaining) {
  return Math.max(0, Math.min(
    Number(accountBalance) || 0,
    Number(budgetRemaining) || 0,
  ))
}

function dayNumber(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number)
  return Math.round(Date.UTC(year, month - 1, day) / 86400000)
}

// 今の期間の「1日あたりの目安」と「月末の着地見込み」。
// 固定費（定期の自動記録）は一度きりの出費として扱い、残りの日は変動費のペースで見込む。
export const PACE_MIN_DAYS = 3

export function calculateSpendingPace({
  periodStartKey, periodEndKey, todayKey,
  safeToSpend = 0, dailyLifeMoney = 0, cashSpent = 0, fixedSpent = 0,
}) {
  const start = dayNumber(periodStartKey)
  const end = dayNumber(periodEndKey)
  const today = dayNumber(todayKey)
  if (!(today >= start && today <= end)) return { active: false }

  const elapsedDays = today - start + 1
  const daysLeft = end - today + 1
  const spent = Math.max(0, Number(cashSpent) || 0)
  const variableSpent = Math.max(0, spent - Math.max(0, Number(fixedSpent) || 0))
  const budget = Number(dailyLifeMoney) || 0
  const dailyAllowance = Math.max(0, Math.floor((Number(safeToSpend) || 0) / daysLeft))

  if (elapsedDays < PACE_MIN_DAYS) {
    return { active: true, status: 'unknown', daysLeft, dailyAllowance }
  }

  const projectedSpent = Math.round(spent + (variableSpent / elapsedDays) * (daysLeft - 1))
  const projectedRemaining = budget - projectedSpent
  let status = 'good'
  if (budget <= 0 ? projectedSpent > 0 : projectedSpent > budget) status = 'over'
  else if (budget > 0 && projectedSpent > budget * 0.9) status = 'caution'
  return { active: true, status, daysLeft, dailyAllowance, projectedSpent, projectedRemaining }
}
