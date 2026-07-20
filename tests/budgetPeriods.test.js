import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateCashBudgetSpending,
  calculateSimpleBudgetPlan,
  calculateSafeToSpend,
  DEFERRED_BUDGET_KEY,
  makeBudgetPeriodKey,
  resolveBudgetPeriod,
  resolveDeferredBudgetMode,
} from '../src/lib/budgetPeriods.js'

test('月別予算が従来値より優先される', () => {
  const key = makeBudgetPeriodKey('食費', 'calendar', '2026-07')
  const resolved = resolveBudgetPeriod({ 食費: 10000, [key]: 12000 }, 'calendar', '2026-07')
  assert.equal(resolved.食費, 12000)
})

test('別の月にはその月の予算を混ぜない', () => {
  const july = makeBudgetPeriodKey('食費', 'calendar', '2026-07')
  const august = makeBudgetPeriodKey('食費', 'calendar', '2026-08')
  const all = { 食費: 10000, [july]: 12000, [august]: 8000 }
  assert.equal(resolveBudgetPeriod(all, 'calendar', '2026-07').食費, 12000)
  assert.equal(resolveBudgetPeriod(all, 'calendar', '2026-08').食費, 8000)
  assert.equal(resolveBudgetPeriod(all, 'calendar', '2026-09').食費, 10000)
})

test('カレンダー月と給料日サイクルを分離する', () => {
  const calendar = makeBudgetPeriodKey('食費', 'calendar', '2026-07')
  const cycle = makeBudgetPeriodKey('__cyc:食費', 'cycle', '2026-07-25')
  const all = { [calendar]: 11000, [cycle]: 9000 }
  assert.equal(resolveBudgetPeriod(all, 'calendar', '2026-07').食費, 11000)
  assert.equal(resolveBudgetPeriod(all, 'cycle', '2026-07-25')['__cyc:食費'], 9000)
})

test('後払いを除外し、手動実績を合計へ反映する', () => {
  const transactions = [
    { type: 'expense', category: '食費', amount: 1000 },
    { type: 'expense', category: '交通費', amount: 500 },
    { type: 'credit', category: '食費', amount: 3000 },
  ]
  const result = calculateCashBudgetSpending(transactions, [{ name: '食費' }, { name: '交通費' }], { 食費: 800 })
  assert.deepEqual(result.categorySpending, { 食費: 1000, 交通費: 500 })
  assert.equal(result.totalSpent, 1300)
})

test('全カテゴリの後払いをまとめて含められる', () => {
  const transactions = [
    { type: 'expense', category: '食費', amount: 1000 },
    { type: 'credit', category: '食費', amount: 3000 },
    { type: 'deferred', category: '交通費', amount: 2000 },
  ]
  const result = calculateCashBudgetSpending(
    transactions,
    [{ name: '食費' }, { name: '交通費' }],
    {},
    true,
  )
  assert.deepEqual(result.categorySpending, { 食費: 4000, 交通費: 2000 })
  assert.equal(result.totalSpent, 6000)
  assert.equal(DEFERRED_BUDGET_KEY, '__include_deferred_all')
})

test('全体設定を優先し、以前のカテゴリ別設定も初回だけ引き継ぐ', () => {
  assert.equal(resolveDeferredBudgetMode({ '__include_deferred:食費': 1 }), true)
  assert.equal(resolveDeferredBudgetMode({ '__include_deferred:食費': 1, [DEFERRED_BUDGET_KEY]: 0 }), false)
})

test('収入から先取り貯金と全支出を引いて残額を計算する', () => {
  const plan = calculateSimpleBudgetPlan({
    income: 200000,
    savingTarget: 30000,
    cashSpent: 50000,
    creditSpent: 20000,
    cardPaymentDue: 40000,
  })
  assert.deepEqual(plan, {
    usableMoney: 170000,
    dailyLifeMoney: 130000,
    cardPaymentDue: 40000,
    totalSpent: 70000,
    remainingMoney: 80000,
    cashRate: 71,
  })
})

test('新しいクレカ利用額は今期の現金生活費から二重に引かない', () => {
  const plan = calculateSimpleBudgetPlan({
    income: 100000,
    savingTarget: 10000,
    cashSpent: 20000,
    creditSpent: 35000,
    cardPaymentDue: 30000,
  })
  assert.equal(plan.cardPaymentDue, 30000)
  assert.equal(plan.dailyLifeMoney, 60000)
  assert.equal(plan.remainingMoney, 40000)
})

test('実残高と予算残りの少ないほうを今使える金額にする', () => {
  assert.equal(calculateSafeToSpend(80000, 60000), 60000)
  assert.equal(calculateSafeToSpend(30000, 60000), 30000)
  assert.equal(calculateSafeToSpend(30000, -1000), 0)
})
