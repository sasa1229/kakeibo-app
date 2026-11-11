import test from 'node:test'
import assert from 'node:assert/strict'
import { findFrequentEntries } from '../src/lib/frequentEntries.js'

const tx = (date, memo, amount, extra = {}) => ({ type: 'expense', category: '食費', asset_id: 'a1', date, memo, amount, ...extra })
const options = { todayKey: '2026-11-10' }

test('3回以上入れた組み合わせを回数の多い順に返し、金額は一番新しいものを使う', () => {
  const list = findFrequentEntries([
    tx('2026-11-01', 'コンビニ', 500), tx('2026-11-05', 'コンビニ', 650), tx('2026-11-07', 'コンビニ', 480), tx('2026-11-08', 'コンビニ', 300),
    tx('2026-11-02', 'ガソリン', 1000, { category: '交通費' }), tx('2026-11-04', 'ガソリン', 900, { category: '交通費' }), tx('2026-11-06', 'ガソリン', 1200, { category: '交通費' }),
    tx('2026-11-03', 'マック', 470), tx('2026-11-09', 'マック', 490),
  ], options)
  assert.deepEqual(list.map(item => [item.memo, item.count, item.amount]), [['コンビニ', 4, 300], ['ガソリン', 3, 1200]])
})

test('出すのは2つまで', () => {
  const many = ['a', 'b', 'c'].flatMap(memo => [1, 2, 3].map(day => tx(`2026-11-0${day}`, memo, 100)))
  assert.equal(findFrequentEntries(many, options).length, 2)
})

test('自動記録・古い明細・貯金・貯金目標の支出は数えない', () => {
  const list = findFrequentEntries([
    ...[1, 2, 3].map(day => tx(`2026-11-0${day}`, 'iCloud', 150, { is_recurring: true })),
    ...[1, 2, 3].map(day => tx(`2026-07-0${day}`, 'コンビニ', 500)),
    ...[1, 2, 3].map(day => tx(`2026-11-0${day}`, '貯金', 500, { type: 'saving' })),
    ...[1, 2, 3].map(day => tx(`2026-11-0${day}`, '旅行', 500, { goal_id: 'g1' })),
  ], options)
  assert.equal(list.length, 0)
})

test('クレカはカードごとにまとめ、ひらがなとカタカナの違いは同じものとして数える', () => {
  const card = (date, memo) => tx(date, memo, 900, { type: 'credit', category: '娯楽・趣味', credit_card: '三井住友カード', asset_id: 'bank' })
  const list = findFrequentEntries([card('2026-11-01', 'まんが'), card('2026-11-02', 'マンガ'), card('2026-11-03', 'まんが')], { ...options, types: ['credit', 'deferred'] })
  assert.equal(list.length, 1)
  assert.deepEqual([list[0].cardName, list[0].count, list[0].assetId], ['三井住友カード', 3, ''])
})
