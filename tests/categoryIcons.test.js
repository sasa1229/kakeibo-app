import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveCategoryIcon } from '../src/lib/categoryIcons.js'

test('保存済みの有効なアイコンIDがあればそれを優先する', () => {
  assert.equal(resolveCategoryIcon('食費', 'pizza'), 'pizza')
  assert.equal(resolveCategoryIcon('食費', 'ti-tools-kitchen'), 'utensils')
})

test('未設定の初期カテゴリ名から適切なアイコンを補完する', () => {
  assert.equal(resolveCategoryIcon('食費', null), 'utensils')
  assert.equal(resolveCategoryIcon('ファッション', ''), 'shirt')
  assert.equal(resolveCategoryIcon('交通費', undefined), 'train')
  assert.equal(resolveCategoryIcon('通信費', null), 'phone')
  assert.equal(resolveCategoryIcon('日用品', null), 'shopping-bag')
  assert.equal(resolveCategoryIcon('ポイント利用', null), 'star')
  assert.equal(resolveCategoryIcon('クレカ支払い', null), 'credit-card')
})

test('該当しない未知の名前や空文字はnullを返す', () => {
  assert.equal(resolveCategoryIcon('', null), null)
  assert.equal(resolveCategoryIcon('なぞの項目', null), null)
})
