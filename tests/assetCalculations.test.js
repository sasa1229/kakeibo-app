import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateAssetMonthlyFlow, getAssetBalanceDelta } from '../src/lib/assetCalculations.js'

test('クレカ利用と後払いは利用時に資産残高を減らさない', () => {
  assert.equal(getAssetBalanceDelta({ type: 'credit', amount: 1000 }), 0)
  assert.equal(getAssetBalanceDelta({ type: 'deferred', amount: 1000 }), 0)
})

test('通常支出と実際の引き落としだけ資産残高を減らす', () => {
  assert.equal(getAssetBalanceDelta({ type: 'expense', amount: 500 }), -500)
  assert.equal(getAssetBalanceDelta({ type: 'payment', amount: 1200 }), -1200)
})

test('今月の資産収支でカード利用と引き落としを二重計上しない', () => {
  const result = calculateAssetMonthlyFlow([
    { type: 'income', amount: 10000, asset_id: 'a', date: '2026-07-01' },
    { type: 'credit', amount: 3000, asset_id: 'a', date: '2026-07-02' },
    { type: 'payment', amount: 3000, asset_id: 'a', date: '2026-07-20' },
  ], '2026-07')
  assert.deepEqual(result, { income: 10000, expense: 3000 })
})

test('残高調整は、増減の向きどおり残高を動かし、月の収入・支出には入らない', async () => {
  const { getAssetBalanceDelta, calculateAssetMonthlyFlow } = await import('../src/lib/assetCalculations.js')
  assert.equal(getAssetBalanceDelta({ type: 'adjustment', amount: -1500 }), -1500)
  assert.equal(getAssetBalanceDelta({ type: 'adjustment', amount: 2000 }), 2000)
  const flow = calculateAssetMonthlyFlow([{ type: 'adjustment', amount: -1500, asset_id: 'a', date: '2026-12-01' }], '2026-12')
  assert.deepEqual(flow, { income: 0, expense: 0 })
})
