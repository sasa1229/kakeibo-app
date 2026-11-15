import test from 'node:test'
import assert from 'node:assert/strict'
import { findCategory, normalizeCategoryName } from '../src/lib/categoryLookup.js'

const categories = [
  { name: '娯楽・趣味', color: '#3b82f6' },
  { name: 'ｶﾌｪ', color: '#f59e0b' },
]

test('同じ名前のカテゴリを見つける', () => {
  assert.equal(findCategory(categories, '娯楽・趣味').color, '#3b82f6')
})

test('前後の空白や全角/半角が違っても同じカテゴリとみなす', () => {
  assert.equal(findCategory(categories, ' 娯楽・趣味 ').color, '#3b82f6')
  assert.equal(findCategory(categories, 'カフェ').color, '#f59e0b')
  assert.equal(normalizeCategoryName('ｶﾌｪ '), 'カフェ')
})

test('見つからないときや空のときは null', () => {
  assert.equal(findCategory(categories, '食費'), null)
  assert.equal(findCategory(categories, ''), null)
  assert.equal(findCategory(null, '食費'), null)
})
