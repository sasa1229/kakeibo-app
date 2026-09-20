import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dueTotalForMonth,
  isScheduleDueInMonth,
  monthlyAmount,
  scheduleIntervalLabel,
  summarizeSubscriptions,
} from '../src/lib/recurring.js'

const monthly = { id: 'a', name: 'Netflix', amount: 1490, payment_months: 1, start_month: '2026-07', category: '娯楽' }
const yearly = { id: 'b', name: 'Amazonプライム', amount: 5900, payment_months: 12, start_month: '2026-03', category: '娯楽' }
const quarterly = { id: 'c', name: '保険', amount: 9000, payment_months: 3, start_month: '2026-05', category: '保険' }

test('開始月より前は対象外、開始月以降は毎月対象', () => {
  assert.equal(isScheduleDueInMonth(monthly, '2026-06'), false)
  assert.equal(isScheduleDueInMonth(monthly, '2026-07'), true)
  assert.equal(isScheduleDueInMonth(monthly, '2027-01'), true)
})

test('年払い・複数月ごとは開始月からの周期で対象になる', () => {
  assert.equal(isScheduleDueInMonth(yearly, '2026-03'), true)
  assert.equal(isScheduleDueInMonth(yearly, '2026-09'), false)
  assert.equal(isScheduleDueInMonth(yearly, '2027-03'), true)
  assert.equal(isScheduleDueInMonth(quarterly, '2026-08'), true)
  assert.equal(isScheduleDueInMonth(quarterly, '2026-09'), false)
})

test('開始月がない古いデータは最終記録月から周期を数える', () => {
  const legacy = { payment_months: 2, last_paid_month: '2026-06', created_at: '2026-01-10T00:00:00Z' }
  assert.equal(isScheduleDueInMonth(legacy, '2026-08'), true)
  assert.equal(isScheduleDueInMonth(legacy, '2026-07'), false)
})

test('月あたり金額とラベル', () => {
  assert.equal(monthlyAmount(yearly), 5900 / 12)
  assert.equal(scheduleIntervalLabel(monthly), '毎月')
  assert.equal(scheduleIntervalLabel(yearly), '年1回')
  assert.equal(scheduleIntervalLabel(quarterly), '3か月ごと')
})

test('サブスク集計は停止中を除き、年払いを月割りにする', () => {
  const paused = { ...monthly, id: 'd', amount: 999, is_active: false }
  const summary = summarizeSubscriptions([monthly, yearly, quarterly, paused])
  assert.equal(summary.count, 3)
  assert.equal(summary.monthly, Math.round(1490 + 5900 / 12 + 9000 / 3))
  assert.equal(summary.yearly, summary.monthly * 12)
  assert.equal(summary.categories[0].name, '保険')
})

test('指定月に実際に請求される合計', () => {
  assert.equal(dueTotalForMonth([monthly, yearly, quarterly], '2026-08'), 1490 + 9000)
  assert.equal(dueTotalForMonth([monthly, yearly, quarterly], '2027-03'), 1490 + 5900)
})
