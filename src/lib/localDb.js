import Dexie from 'dexie'

const db = new Dexie('kakeibo_offline')

db.version(1).stores({
  cache: 'key',          // key: '{table}_{userId}', data: [...], updatedAt
  pending: '++id, tableName, createdAt', // オフライン中の書き込みキュー
})

export default db
