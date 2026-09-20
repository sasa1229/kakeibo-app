import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pendingAdvances,
  pendingByPerson,
  receivedTotal,
  resolveAdvance,
  spendAmount,
  splitEqually,
} from '../src/lib/advances.js'

test('支出は全額から相手の分を引いた自分の分だけを数える', () => {
  assert.equal(spendAmount({ amount: 4000, advance_amount: 2000 }), 2000)
  assert.equal(spendAmount({ amount: 4000, advance_amount: 0 }), 4000)
  assert.equal(spendAmount({ amount: 4000 }), 4000)
  assert.equal(spendAmount({ amount: 4000, advance_amount: 9000 }), 0)
})

test('ポイント利用などのマイナス明細はそのまま', () => {
  assert.equal(spendAmount({ amount: -500, advance_amount: 0 }), -500)
})

test('人数で均等に割る（端数は自分が持つ）', () => {
  assert.deepEqual(splitEqually(4000, 2), { others: 2000, own: 2000, people: 2 })
  assert.deepEqual(splitEqually(4000, 3), { others: 2667, own: 1333, people: 3 })
  assert.deepEqual(splitEqually(1001, 2), { others: 501, own: 500, people: 2 })
})

test('人数は2〜10人に収める', () => {
  assert.equal(splitEqually(1000, 1).people, 2)
  assert.equal(splitEqually(1000, 99).people, 10)
})

test('相手の分の入力：人数で割る／金額を直接入力／エラー', () => {
  assert.deepEqual(resolveAdvance({ mode: 'equal', total: 6000, people: 3 }), { others: 4000, own: 2000, error: null })
  assert.deepEqual(resolveAdvance({ mode: 'amount', total: 6000, amount: 1500 }), { others: 1500, own: 4500, error: null })
  assert.match(resolveAdvance({ mode: 'amount', total: 6000, amount: 0 }).error, /相手の分の金額/)
  assert.match(resolveAdvance({ mode: 'amount', total: 6000, amount: 7000 }).error, /超えています/)
  assert.match(resolveAdvance({ mode: 'equal', total: 0, people: 2 }).error, /金額を入力/)
})

const transactions = [
  { id: 'a', date: '2026-09-10', advance_amount: 2000, advance_person: '彼氏' },
  { id: 'b', date: '2026-09-15', advance_amount: 3000, advance_person: '友達' },
  { id: 'c', date: '2026-09-18', advance_amount: 1000, advance_person: '彼氏' },
  { id: 'd', date: '2026-09-19', advance_amount: 0 },
]
const receipts = [
  { transaction_id: 'a', amount: 500 },
  { transaction_id: 'a', amount: 1500 },
  { transaction_id: 'b', amount: 1000 },
]

test('受け取り済みの合計', () => {
  assert.equal(receivedTotal(receipts, 'a'), 2000)
  assert.equal(receivedTotal(receipts, 'c'), 0)
})

test('もらっていない分だけを新しい順に一覧にし、合計を出す', () => {
  const result = pendingAdvances(transactions, receipts)
  assert.deepEqual(result.items.map(item => [item.transaction.id, item.remaining]), [['c', 1000], ['b', 2000]])
  assert.equal(result.total, 3000)
})

test('相手ごとの未回収額', () => {
  const { items } = pendingAdvances(transactions, receipts)
  assert.deepEqual(pendingByPerson(items), [{ person: '友達', amount: 2000 }, { person: '彼氏', amount: 1000 }])
})
