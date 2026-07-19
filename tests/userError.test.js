import test from 'node:test'
import assert from 'node:assert/strict'
import { getUserErrorMessage } from '../src/lib/userError.js'

test('通信エラーを利用者向けの案内へ変換する', () => {
  assert.match(getUserErrorMessage(new Error('Failed to fetch')), /インターネット接続/)
})

test('英語のDBエラーをそのまま表示しない', () => {
  const message = getUserErrorMessage(new Error('unexpected database failure'), '保存に失敗しました')
  assert.doesNotMatch(message, /unexpected database failure/)
  assert.match(message, /保存に失敗/)
})

test('DBから返された日本語の説明は保持する', () => {
  assert.equal(getUserErrorMessage(new Error('残高が不足しています')), '残高が不足しています')
})
