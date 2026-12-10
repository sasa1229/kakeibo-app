import test from 'node:test'
import assert from 'node:assert/strict'
import {
  POINT_DISCOUNT_CATEGORY,
  isDiscountTx,
  signedCardAmount,
  withDiscountCategory,
} from '../src/lib/transactionDisplay.js'

test('クレカ・後払いのマイナス明細だけを減額・返金と判定する', () => {
  assert.equal(isDiscountTx({ type: 'credit', amount: -1000 }), true)
  assert.equal(isDiscountTx({ type: 'deferred', amount: -500 }), true)
  assert.equal(isDiscountTx({ type: 'credit', amount: 1000 }), false)
  assert.equal(isDiscountTx({ type: 'expense', amount: -500 }), false)
  assert.equal(isDiscountTx({ type: 'saving', amount: -10000 }), false)
})

test('signedCardAmount はクレカ・後払いの減額・返金時だけマイナスにする', () => {
  assert.equal(signedCardAmount('3000', { isCard: true, isDiscount: true }), -3000)
  assert.equal(signedCardAmount('-3000', { isCard: true, isDiscount: true }), -3000)
  assert.equal(signedCardAmount('3000', { isCard: true, isDiscount: false }), 3000)
  assert.equal(signedCardAmount('3000', { isCard: false, isDiscount: true }), 3000)
})

test('withDiscountCategory は減額・返金時だけ「ポイント利用」を先頭に追加し、重複させない', () => {
  const base = [
    { id: '1', name: '食費', color: '#f00' },
    { id: '2', name: 'ファッション', color: '#00f' },
  ]
  assert.deepEqual(withDiscountCategory(base, { includePointCategory: false }).map(c => c.name), ['食費', 'ファッション'])
  assert.deepEqual(withDiscountCategory(base, { includePointCategory: true }).map(c => c.name), [POINT_DISCOUNT_CATEGORY, '食費', 'ファッション'])
  assert.deepEqual(
    withDiscountCategory(base, { includePointCategory: false, selectedCategory: POINT_DISCOUNT_CATEGORY }).map(c => c.name),
    [POINT_DISCOUNT_CATEGORY, '食費', 'ファッション'],
  )
  const withExisting = [...base, { id: '3', name: POINT_DISCOUNT_CATEGORY, color: '#0f0' }]
  assert.deepEqual(
    withDiscountCategory(withExisting, { includePointCategory: true }).map(c => c.name),
    ['食費', 'ファッション', POINT_DISCOUNT_CATEGORY],
  )
})
