import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateCashBudgetSpending,
  calculateSimpleBudgetPlan,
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

test('後払いを除外し、手動実績をカテゴリ別と合計の両方へ反映する', () => {
  const transactions = [
    { type: 'expense', category: '食費', amount: 1000 },
    { type: 'expense', category: '交通費', amount: 500 },
    { type: 'credit', category: '食費', amount: 3000 },
  ]
  const result = calculateCashBudgetSpending(transactions, [{ name: '食費' }, { name: '交通費' }], { 食費: 800 })
  assert.deepEqual(result.categorySpending, { 食費: 800, 交通費: 500 })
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

test('手元と収入からクレカ支払いと貯金を引き、クレカ上限を足して使えるお金を出す', () => {
  const plan = calculateSimpleBudgetPlan({ handAmount: 6996, income: 90000, cardPaymentDue: 30000, savingTarget: 10000, creditLimit: 30000, categoryBudgetTotal: 56000 })
  assert.deepEqual(plan, { cashUsable: 56996, usableMoney: 86996, unallocated: 30996 })
})

test('支払いが手元と収入を超えたらマイナスのまま見せる', () => {
  const plan = calculateSimpleBudgetPlan({ handAmount: 1000, cardPaymentDue: 5000, categoryBudgetTotal: 2000 })
  assert.deepEqual(plan, { cashUsable: -4000, usableMoney: -4000, unallocated: -6000 })
})
