import { supabase as _supabase } from './supabase'
import db from './localDb'
import { canQueueOfflineWrite, offlineWriteError } from './offlinePolicy'

const cacheKey = (table, userId) => `${table}_${userId}`
// 一部の行だけを取る絞り込み。これを使った結果は表全体の控えとして保存しない
const PARTIAL_FILTERS = new Set(['neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in', 'or', 'not', 'filter', 'match', 'contains', 'limit', 'range'])

// 前回読み込んだ内容（スマホ内の控え）。画面をすぐ表示するために使い、最新の内容はあとで読み込む
export async function readCache(table, userId) {
  return fromCache(table, userId)
}

async function fromCache(table, userId) {
  try {
    const entry = await db.cache.get(cacheKey(table, userId))
    return entry?.data ?? null
  } catch { return null }
}

async function toCache(table, userId, data) {
  try {
    await db.cache.put({
      key: cacheKey(table, userId),
      data: Array.isArray(data) ? data : [data],
      updatedAt: Date.now(),
    })
  } catch (e) { console.warn('cache write failed', e) }
}

async function updateInCache(table, userId, id, updates) {
  const cached = await fromCache(table, userId)
  if (cached) await toCache(table, userId, cached.map(item => item.id === id ? { ...item, ...updates } : item))
}

async function removeFromCache(table, userId, id) {
  const cached = await fromCache(table, userId)
  if (cached) await toCache(table, userId, cached.filter(item => item.id !== id))
}

async function prependToCache(table, userId, items) {
  const cached = await fromCache(table, userId) || []
  const newItems = Array.isArray(items) ? items : [items]
  await toCache(table, userId, [...newItems, ...cached])
}

function createOfflineQuery(tableName, realQuery) {
  const state = {
    operation: 'select',
    userId: null,
    single: false,
    insertData: null,
    updateData: null,
    filters: [],
  }

  function wrap(q) {
    return new Proxy(q, {
      get(target, prop) {
        if (prop === 'then') return (resolve, reject) => resolve$(target, tableName, state).then(resolve, reject)
        if (prop === 'catch') return fn => resolve$(target, tableName, state).catch(fn)
        if (prop === 'finally') return fn => resolve$(target, tableName, state).finally(fn)

        return (...args) => {
          if (PARTIAL_FILTERS.has(prop)) state.partial = true
          switch (prop) {
            case 'select': state.columns = args[0] ?? '*'; break
            case 'eq':
              state.filters.push({ col: args[0], val: args[1] })
              if (args[0] === 'user_id') state.userId = args[1]
              else if (args[0] === 'id' && tableName === 'profiles') state.userId = args[1]
              else state.partial = true
              break
            case 'single': state.single = true; break
            case 'insert': {
              state.operation = 'insert'; state.insertData = args[0]
              const d = Array.isArray(args[0]) ? args[0][0] : args[0]
              if (d?.user_id) state.userId = d.user_id
              break
            }
            case 'update': state.operation = 'update'; state.updateData = args[0]; break
            case 'delete': state.operation = 'delete'; break
            case 'upsert': {
              state.operation = 'upsert'; state.insertData = args[0]
              const du = Array.isArray(args[0]) ? args[0][0] : args[0]
              if (du?.user_id) state.userId = du.user_id
              if (du?.id && tableName === 'profiles') state.userId = du.id
              break
            }
          }
          return wrap(target[prop](...args))
        }
      },
    })
  }
  return wrap(realQuery)
}

async function resolve$(realTarget, tableName, state) {
  // --- 読み込み ---
  if (state.operation === 'select') {
    if (!navigator.onLine && state.userId) {
      const cached = await fromCache(tableName, state.userId)
      if (cached !== null) {
        const data = state.single ? (cached[0] ?? null) : cached
        return { data, error: null }
      }
      return { data: state.single ? null : [], error: null }
    }
    const result = await realTarget
    // 全部の列・全部の行を読んだときだけ控えを置き換える（一部だけ読んだ結果で控えを壊さない）
    const wholeTable = !state.partial && (!state.columns || state.columns.trim() === '*')
    if (!result.error && result.data !== undefined && state.userId && (wholeTable || tableName === 'profiles')) {
      if (state.single && result.data) {
        const existing = await fromCache(tableName, state.userId)
        const merged = existing?.length ? [{ ...existing[0], ...result.data }] : [result.data]
        await toCache(tableName, state.userId, merged)
      } else if (!state.single && result.data) {
        await toCache(tableName, state.userId, result.data)
      }
    }
    return result
  }

  // --- 書き込み（オフライン）---
  if (!navigator.onLine) {
    const userId = state.userId
    if (!userId || !canQueueOfflineWrite(tableName, state.operation, state.filters)) {
      return { data: null, error: offlineWriteError(tableName) }
    }
    const queueEntry = {
      tableName,
      operation: state.operation,
      data: state.insertData ?? state.updateData ?? null,
      userId,
      filters: state.filters,
      status: 'pending',
      retryCount: 0,
      lastError: null,
      createdAt: Date.now(),
    }
    if (state.operation === 'insert' || state.operation === 'upsert') {
      const items = Array.isArray(state.insertData) ? state.insertData : [state.insertData]
      const withTempId = items.map(item => ({
        ...item,
        id: item.id || `tmp_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        _pending: true,
      }))
      if (userId) await prependToCache(tableName, userId, withTempId)
      await db.pending.add(queueEntry)
      return { data: Array.isArray(state.insertData) ? withTempId : withTempId[0], error: null }
    }
    if (state.operation === 'update' && userId) {
      const idFilter = state.filters.find(f => f.col === 'id')
      if (idFilter) await updateInCache(tableName, userId, idFilter.val, state.updateData)
      await db.pending.add(queueEntry)
      return { data: state.updateData, error: null }
    }
    if (state.operation === 'delete' && userId) {
      const idFilter = state.filters.find(f => f.col === 'id')
      if (idFilter) await removeFromCache(tableName, userId, idFilter.val)
      await db.pending.add(queueEntry)
      return { data: null, error: null }
    }
    return { data: null, error: { message: 'オフライン中のため操作できません' } }
  }

  // --- 書き込み（オンライン）---
  const result = await realTarget
  if (!result.error && state.userId) {
    try {
      await db.cache.delete(cacheKey(tableName, state.userId))
    } catch (e) {
      console.warn('cache invalidation failed', e)
    }
  }
  return result
}

export const supabase = new Proxy(_supabase, {
  get(target, prop) {
    if (prop === 'from') return tableName => createOfflineQuery(tableName, target.from(tableName))
    if (prop === 'rpc') return async (...args) => {
      if (!navigator.onLine) {
        return { data: null, error: offlineWriteError('transactions') }
      }
      const result = await target.rpc(...args)
      if (!result.error) {
        try {
          const { data: { user } } = await target.auth.getUser()
          if (user) {
            await Promise.all([
              db.cache.delete(cacheKey('assets', user.id)),
              db.cache.delete(cacheKey('transactions', user.id)),
            ])
          }
        } catch (e) {
          console.warn('RPC cache invalidation failed', e)
        }
      }
      return result
    }
    const val = target[prop]
    return typeof val === 'function' ? val.bind(target) : val
  },
})
