import test from 'node:test'
import assert from 'node:assert/strict'

// ブラウザの localStorage の代わり
const store = new Map()
globalThis.localStorage = {
  get length() { return store.size },
  key: index => [...store.keys()][index] ?? null,
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
}
const { clearOtherAccountStorage } = await import('../src/lib/accountStorage.js')

const me = { id: 'me', app_metadata: {} }
const demo = { id: 'demo', app_metadata: { demo: true } }

test('はじめての確認でいつものアカウントなら、入力の補助はそのまま残す', () => {
  store.clear()
  store.set('advancePersons', '["ともだち"]')
  store.set('navStyle', 'bottom')
  clearOtherAccountStorage(me)
  assert.equal(store.get('advancePersons'), '["ともだち"]')
})

test('別のアカウント（デモ）に切り替えたら、相手の名前や前回の口座を消す。見た目の設定は残す', () => {
  store.clear()
  store.set('kakeiboAccountOwner', 'me')
  for (const key of ['advancePersons', 'advanceLastPerson', 'addLastAssetId', 'mspent:2026-11-01:食費', 'psBilling']) store.set(key, 'x')
  store.set('navStyle', 'bottom')
  clearOtherAccountStorage(demo)
  assert.deepEqual([...store.keys()].sort(), ['kakeiboAccountOwner', 'navStyle'])
  assert.equal(store.get('kakeiboAccountOwner'), 'demo')
})

test('はじめての確認がデモなら、残っている名前を消す', () => {
  store.clear()
  store.set('advancePersons', '["ともだち"]')
  clearOtherAccountStorage(demo)
  assert.equal(store.has('advancePersons'), false)
})
