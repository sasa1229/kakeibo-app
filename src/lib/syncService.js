import { supabase as _supabase } from './supabase'
import db from './localDb'
import { canQueueOfflineWrite, summarizeSyncResults } from './offlinePolicy'

let syncPromise = null

function cleanItem(item) {
  if (!item) return item
  const { _pending, ...rest } = item
  if (typeof rest.id === 'string' && rest.id.startsWith('tmp_')) {
    const { id, ...withoutId } = rest
    return withoutId
  }
  return rest
}

async function runSync() {
  let pending
  try { pending = await db.pending.orderBy('createdAt').toArray() } catch (error) {
    console.error('[Sync] キューを読み込めません:', error)
    return { succeeded: 0, failed: 1, completed: false }
  }
  if (!pending.length) return { succeeded: 0, failed: 0, completed: true }

  const { data: { user } } = await _supabase.auth.getUser()
  if (!user) return { succeeded: 0, failed: pending.length, completed: false }

  console.log(`[Sync] ${pending.length}件を同期中...`)
  const results = []
  for (const op of pending) {
    try {
      if (op.userId !== user.id || !canQueueOfflineWrite(op.tableName, op.operation, op.filters)) {
        throw new Error('現在のユーザーでは同期できない操作です')
      }
      let error = null
      const clean = Array.isArray(op.data) ? op.data.map(cleanItem) : cleanItem(op.data)

      if (op.operation === 'insert') {
        ;({ error } = await _supabase.from(op.tableName).insert(clean))
      } else if (op.operation === 'upsert') {
        ;({ error } = await _supabase.from(op.tableName).upsert(clean))
      } else if (op.operation === 'update') {
        const idFilter = op.filters?.find(f => f.col === 'id')
        if (idFilter) ({ error } = await _supabase.from(op.tableName).update(op.data).eq('id', idFilter.val))
      } else if (op.operation === 'delete') {
        const idFilter = op.filters?.find(f => f.col === 'id')
        if (idFilter) ({ error } = await _supabase.from(op.tableName).delete().eq('id', idFilter.val))
      }

      if (error) throw error
      if (!error) {
        await db.pending.delete(op.id)
        if (op.userId) await db.cache.delete(`${op.tableName}_${op.userId}`)
        results.push({ ok: true, id: op.id })
        console.log(`[Sync] ${op.tableName} ${op.operation} 完了`)
      }
    } catch (error) {
      await db.pending.update(op.id, {
        status: 'failed',
        retryCount: (op.retryCount || 0) + 1,
        lastError: error.message || String(error),
        lastAttemptAt: Date.now(),
      })
      results.push({ ok: false, id: op.id })
      console.error('[Sync] エラー:', error)
    }
  }

  const summary = summarizeSyncResults(results)
  window.dispatchEvent(new CustomEvent(
    summary.completed ? 'offline-sync-complete' : 'offline-sync-failed',
    { detail: summary },
  ))
  console.log(summary.completed ? '[Sync] 同期完了' : `[Sync] ${summary.failed}件が未同期です`)
  return summary
}

export function syncPending() {
  if (!navigator.onLine) return Promise.resolve({ succeeded: 0, failed: 0, completed: false })
  if (!syncPromise) syncPromise = runSync().finally(() => { syncPromise = null })
  return syncPromise
}

export function setupSyncOnReconnect() {
  window.addEventListener('online', syncPending)
  // 前回終了時に残ったキューも、オンライン起動時に再試行する。
  if (navigator.onLine) void syncPending()
  return () => window.removeEventListener('online', syncPending)
}
