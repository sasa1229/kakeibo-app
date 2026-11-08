import test from 'node:test'
import assert from 'node:assert/strict'
import { moveItem, sortOrderChanges } from '../src/lib/sortOrder.js'
import { orderServices } from '../src/lib/paymentServices.js'

const assets = [
  { id: 'a', sort_order: 99 },
  { id: 'b', sort_order: 99 },
  { id: 'c', sort_order: 99 },
]
const ids = list => list.map(asset => asset.id)

test('項目を上下に1つ動かせる', () => {
  assert.deepEqual(ids(moveItem(assets, 'b', -1)), ['b', 'a', 'c'])
  assert.deepEqual(ids(moveItem(assets, 'b', 1)), ['a', 'c', 'b'])
})

test('端の項目はそれ以上動かない', () => {
  assert.deepEqual(ids(moveItem(assets, 'a', -1)), ['a', 'b', 'c'])
  assert.deepEqual(ids(moveItem(assets, 'c', 1)), ['a', 'b', 'c'])
  assert.deepEqual(ids(moveItem(assets, 'none', 1)), ['a', 'b', 'c'])
})

test('元の配列は変更しない', () => {
  moveItem(assets, 'b', -1)
  assert.deepEqual(ids(assets), ['a', 'b', 'c'])
})

test('全部同じ番号のときは、全項目に番号を振り直す', () => {
  assert.deepEqual(sortOrderChanges(moveItem(assets, 'c', -1)), [
    { id: 'a', sort_order: 1 },
    { id: 'c', sort_order: 2 },
    { id: 'b', sort_order: 3 },
  ])
})

test('番号が変わる項目だけを更新する', () => {
  const numbered = [{ id: 'a', sort_order: 1 }, { id: 'b', sort_order: 2 }, { id: 'c', sort_order: 3 }]
  assert.deepEqual(sortOrderChanges(numbered), [])
  assert.deepEqual(sortOrderChanges(moveItem(numbered, 'c', -1)), [
    { id: 'c', sort_order: 2 },
    { id: 'b', sort_order: 3 },
  ])
})

test('カードの一覧はクレカ→後払いの順にまとめ、それぞれの順番は保つ', () => {
  const services = [
    { id: 'p1', kind: 'deferred' },
    { id: 'c1', kind: 'credit_card' },
    { id: 'p2', kind: 'deferred' },
    { id: 'c2', kind: 'credit_card' },
  ]
  assert.deepEqual(ids(orderServices(services)), ['c1', 'c2', 'p1', 'p2'])
  assert.deepEqual(orderServices(null), [])
})
