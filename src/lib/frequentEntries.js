// 追加画面の「よく使う」：最近くり返し入れた組み合わせ（種類・カテゴリ・口座・メモ）を回数の多い順に返す
export const FREQUENT_DAYS = 90
export const FREQUENT_MIN_COUNT = 2

export function findFrequentEntries(transactions, { todayKey, days = FREQUENT_DAYS, limit = 4 } = {}) {
  const [y, m, d] = String(todayKey).split('-').map(Number)
  const since = new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10)
  const groups = new Map()
  for (const t of transactions || []) {
    if (!['expense', 'income'].includes(t.type) || t.goal_id || !t.date || t.date < since || t.date > todayKey) continue
    if (!(Number(t.amount) > 0)) continue
    const memo = (t.memo || '').trim()
    const key = [t.type, memo, t.category || '', t.asset_id || ''].join('\u0000')
    const group = groups.get(key)
    if (group) {
      group.count += 1
      if (t.date > group.date) Object.assign(group, { date: t.date, amount: Number(t.amount) })
    } else {
      groups.set(key, { type: t.type, memo, category: t.category || '', assetId: t.asset_id || '', amount: Number(t.amount), date: t.date, count: 1 })
    }
  }
  return [...groups.values()]
    .filter(group => group.count >= FREQUENT_MIN_COUNT)
    .sort((a, b) => b.count - a.count || b.date.localeCompare(a.date))
    .slice(0, limit)
}
