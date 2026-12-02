import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canQueueOfflineWrite,
  offlineNotice,
  offlineWriteError,
  summarizeSyncResults,
} from '../src/lib/offlinePolicy.js'

test('残高と明細の書き込みはオフラインで保留しない', () => {
  assert.equal(canQueueOfflineWrite('assets', 'update', [{ col: 'id', val: 'asset-1' }]), false)
  assert.equal(canQueueOfflineWrite('transactions', 'insert'), false)
  assert.match(offlineWriteError('transactions').message, /オンライン/)
})

test('設定系の追加とID指定編集だけを保留できる', () => {
  assert.equal(canQueueOfflineWrite('categories', 'insert'), true)
  assert.equal(canQueueOfflineWrite('budgets', 'update', [{ col: 'id', val: 'budget-1' }]), true)
  assert.equal(canQueueOfflineWrite('budgets', 'update', [{ col: 'category', val: '食費' }]), false)
  assert.equal(canQueueOfflineWrite('friends', 'insert'), false)
})

test('1件でも失敗した同期を完了扱いにしない', () => {
  assert.deepEqual(summarizeSyncResults([{ ok: true }, { ok: false }]), {
    succeeded: 1,
    failed: 1,
    completed: false,
  })
  assert.equal(summarizeSyncResults([{ ok: true }]).completed, true)
})

test('オフライン時の案内は、何ができないかと、どうすればよいかを伝える', () => {
  const notice = offlineNotice('カードを保存できません')
  assert.equal(notice.type, 'error')
  assert.equal(notice.title, 'カードを保存できません')
  assert.match(notice.message, /通信できる状態/)
  assert.match(offlineNotice().title, /オフライン/)
})
