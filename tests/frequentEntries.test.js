import test from 'node:test'
import assert from 'node:assert/strict'
import { findFrequentEntries } from '../src/lib/frequentEntries.js'

const tx = (date, memo, amount, extra = {}) => ({ type: 'expense', category: '食費', asset_id: 'a1', date, memo, amount, ...extra })

test('2回以上入れた組み合わせを回数の多い順に返し、金額は一番新しいものを使う', () => {
  const list = findFrequentEntries([
    tx('2026-11-01', 'コンビニ', 500),
    tx('2026-11-05', 'コンビニ', 650),
    tx('2026-11-07', 'コンビニ', 480),
    tx('2026-11-02', 'ガソリン', 1000, { category: '交通費' }),
    tx('2026-11-06', 'ガソリン', 1200, { category: '交通費' }),
    tx('2026-11-03', '本', 900),
  ], { todayKey: '2026-11-10' })
  assert.deepEqual(list.map(item => [item.memo, item.count, item.amount]), [['コンビニ', 3, 480], ['ガソリン', 2, 1200]])
})

test('口座やカテゴリが違えば別の組み合わせとして数える', () => {
  const list = findFrequentEntries([
    tx('2026-11-01', 'コンビニ', 500),
    tx('2026-11-02', 'コンビニ', 500, { asset_id: 'a2' }),
  ], { todayKey: '2026-11-10' })
  assert.equal(list.length, 0)
})

test('古い明細・貯金・振替・貯金目標の支出は数えない', () => {
  const list = findFrequentEntries([
    tx('2026-07-01', 'コンビニ', 500),
    tx('2026-07-02', 'コンビニ', 500),
    tx('2026-11-01', '貯金', 500, { type: 'saving' }),
    tx('2026-11-02', '貯金', 500, { type: 'saving' }),
    tx('2026-11-03', '旅行', 500, { goal_id: 'g1' }),
    tx('2026-11-04', '旅行', 500, { goal_id: 'g1' }),
  ], { todayKey: '2026-11-10' })
  assert.equal(list.length, 0)
})

test('件数は上限まで', () => {
  const many = ['a', 'b', 'c', 'd', 'e'].flatMap(memo => [tx('2026-11-01', memo, 100), tx('2026-11-02', memo, 100)])
  assert.equal(findFrequentEntries(many, { todayKey: '2026-11-10', limit: 4 }).length, 4)
})
