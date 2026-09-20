import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateCashBudgetSpending,
  calculateSimpleBudgetPlan,
  calculateSafeToSpend,
  calculateSpendingPace,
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

test('期間外ではペース計算しない', () => {
  const pace = calculateSpendingPace({
    periodStartKey: '2026-09-01', periodEndKey: '2026-09-30', todayKey: '2026-10-02',
  })
  assert.equal(pace.active, false)
})

test('期間の序盤は1日あたりの目安だけ返す', () => {
  const pace = calculateSpendingPace({
    periodStartKey: '2026-09-01', periodEndKey: '2026-09-30', todayKey: '2026-09-02',
    safeToSpend: 29000, dailyLifeMoney: 100000, cashSpent: 5000,
  })
  assert.equal(pace.status, 'unknown')
  assert.equal(pace.daysLeft, 29)
  assert.equal(pace.dailyAllowance, 1000)
})

test('固定費を除いた変動費のペースで月末を見込む', () => {
  // 10日経過・変動費20,000円（1日2,000円）・固定費50,000円。残り20日で+40,000円
  const pace = calculateSpendingPace({
    periodStartKey: '2026-09-01', periodEndKey: '2026-09-30', todayKey: '2026-09-10',
    safeToSpend: 30000, dailyLifeMoney: 100000, cashSpent: 70000, fixedSpent: 50000,
  })
  assert.equal(pace.projectedSpent, 70000 + 2000 * 20)
  assert.equal(pace.projectedRemaining, -10000)
  assert.equal(pace.status, 'over')
  assert.equal(pace.daysLeft, 21)
})

test('予算に収まる見込みなら順調、9割超なら注意', () => {
  const base = {
    periodStartKey: '2026-09-01', periodEndKey: '2026-09-30', todayKey: '2026-09-10',
    safeToSpend: 50000, dailyLifeMoney: 100000,
  }
  assert.equal(calculateSpendingPace({ ...base, cashSpent: 20000 }).status, 'good')
  // 10日で36,000円 → 残り20日で+72,000円 = 108,000円（超過）
  assert.equal(calculateSpendingPace({ ...base, cashSpent: 36000 }).status, 'over')
  // 10日で28,000円 → 28,000 + 56,000 = 84,000円 → 84%（順調）
  assert.equal(calculateSpendingPace({ ...base, cashSpent: 28000 }).status, 'good')
  // 10日で31,000円 → 31,000 + 62,000 = 93,000円 → 93%（注意）
  assert.equal(calculateSpendingPace({ ...base, cashSpent: 31000 }).status, 'caution')
})

test('使える金額がなければ目安は0円になる', () => {
  const pace = calculateSpendingPace({
    periodStartKey: '2026-09-01', periodEndKey: '2026-09-30', todayKey: '2026-09-15',
    safeToSpend: 0, dailyLifeMoney: 0, cashSpent: 0,
  })
  assert.equal(pace.dailyAllowance, 0)
  assert.equal(pace.status, 'good')
})
