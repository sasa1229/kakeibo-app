export const OFFLINE_WRITABLE_TABLES = new Set([
  'profiles',
  'categories',
  'budgets',
  'goals',
  'recurring_schedules',
])

export const MONEY_TABLES = new Set(['assets', 'transactions'])

export function canQueueOfflineWrite(tableName, operation, filters = []) {
  if (!OFFLINE_WRITABLE_TABLES.has(tableName)) return false
  if (!['insert', 'upsert', 'update', 'delete'].includes(operation)) return false
  if (operation === 'update' || operation === 'delete') {
    return filters.some(filter => filter.col === 'id' && filter.val)
  }
  return true
}

export function offlineWriteError(tableName) {
  const moneyMessage = MONEY_TABLES.has(tableName)
    ? '残高を安全に保つため、お金の操作はオンライン時に行ってください'
    : 'この操作はオフライン同期の対象外です。オンライン時にもう一度お試しください'
  return { message: moneyMessage, code: 'OFFLINE_WRITE_BLOCKED' }
}

// オフラインのとき、押す前に止めて出す案内（各画面で共通）
export function offlineNotice(title = 'オフラインのため実行できません') {
  return { type: 'error', title, message: '通信できる状態になってから、もう一度お試しください。' }
}

export function summarizeSyncResults(results) {
  const succeeded = results.filter(result => result.ok).length
  const failed = results.length - succeeded
  return { succeeded, failed, completed: failed === 0 }
}
