import { supabase as _supabase } from './supabase'
import db from './localDb'

function cleanItem(item) {
  if (!item) return item
  const { _pending, ...rest } = item
  if (typeof rest.id === 'string' && rest.id.startsWith('tmp_')) {
    const { id, ...withoutId } = rest
    return withoutId
  }
  return rest
}

export async function syncPending() {
  let pending
  try { pending = await db.pending.orderBy('createdAt').toArray() } catch { return }
  if (!pending.length) return

  console.log(`[Sync] ${pending.length}件を同期中...`)
  for (const op of pending) {
    try {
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

      if (!error) {
        await db.pending.delete(op.id)
        if (op.userId) await db.cache.delete(`${op.tableName}_${op.userId}`)
        console.log(`[Sync] ${op.tableName} ${op.operation} 完了`)
      }
    } catch (e) { console.error('[Sync] エラー:', e) }
  }

  window.dispatchEvent(new CustomEvent('offline-sync-complete'))
  console.log('[Sync] 同期完了')
}

export function setupSyncOnReconnect() {
  window.addEventListener('online', syncPending)
}
