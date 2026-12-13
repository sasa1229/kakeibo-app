import { test } from 'node:test'
import assert from 'node:assert/strict'
import { billingMonthFor } from '../src/lib/billingMonth.js'

test('締め日未設定は利用月の翌月', () => {
  assert.equal(billingMonthFor('2026-12-13', null, 26), '2027-01')
  assert.equal(billingMonthFor('2026-12-13', 15, null), '2027-01')
})
test('15日締め・翌月10日払い', () => {
  assert.equal(billingMonthFor('2026-12-15', 15, 10), '2027-01')
  assert.equal(billingMonthFor('2026-12-16', 15, 10), '2027-02')
})
test('15日締め・当月末払い(引き落とし日が締め日より後)', () => {
  assert.equal(billingMonthFor('2026-12-10', 15, 25), '2026-12')
  assert.equal(billingMonthFor('2026-12-16', 15, 25), '2027-01')
})
test('月末締め・翌月26日払い', () => {
  assert.equal(billingMonthFor('2026-12-31', 31, 26), '2027-01')
  assert.equal(billingMonthFor('2027-02-28', 31, 26), '2027-03')
})
