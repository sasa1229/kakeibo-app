import test from 'node:test'
import assert from 'node:assert/strict'
import { createRunLog } from '../supabase/functions/_shared/runLog.js'

function capture(fn) {
  const lines = { log: [], error: [] }
  const original = { log: console.log, error: console.error }
  console.log = line => lines.log.push(line)
  console.error = line => lines.error.push(line)
  try { fn() } finally { Object.assign(console, original) }
  return lines
}

test('成功した実行は1行の run_summary として通常ログに出す', () => {
  let clock = 1000
  const run = createRunLog('push-notify', 'request', () => clock)
  run.set('kind', 'scheduled')
  run.count('pushAttempted', 3)
  run.count('pushDelivered')
  run.count('pushDelivered')
  clock = 1250
  const lines = capture(() => run.finish({ ok: true }))
  assert.equal(lines.log.length, 1)
  assert.equal(lines.error.length, 0)
  assert.deepEqual(JSON.parse(lines.log[0]), {
    log: 'run_summary', fn: 'push-notify', kind: 'scheduled', ok: true, status: 200, ms: 250,
    pushAttempted: 3, pushDelivered: 2,
  })
})

test('失敗した実行はエラーログに出し、理由とステータスを残す', () => {
  const run = createRunLog('demo-login', 'login', () => 0)
  const lines = capture(() => run.finish({ ok: false, status: 502, reason: 'Demo sign-in failed' }))
  assert.equal(lines.log.length, 0)
  const entry = JSON.parse(lines.error[0])
  assert.equal(entry.ok, false)
  assert.equal(entry.status, 502)
  assert.equal(entry.reason, 'Demo sign-in failed')
})
