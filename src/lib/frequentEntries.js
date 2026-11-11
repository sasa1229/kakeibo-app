import { normalizeText } from './categorizationRules.js'

// 追加画面の「よく使う」：最近くり返し入れた組み合わせを回数の多い順に返す
// 収支タブは（種類・カテゴリ・口座・メモ）、クレカタブは（カード・カテゴリ・メモ）でまとめる
export const FREQUENT_DAYS = 90
export const FREQUENT_MIN_COUNT = 3
const CARD_TYPES = ['credit', 'deferred']

export function findFrequentEntries(transactions, { todayKey, days = FREQUENT_DAYS, minCount = FREQUENT_MIN_COUNT, limit = 2, types = ['expense', 'income'] } = {}) {
  const [y, m, d] = String(todayKey).split('-').map(Number)
  const since = new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10)
  const groups = new Map()
  for (const t of transactions || []) {
    // 自動で記録されたサブスク・貯金目標の支出は、自分で入れたものではないので数えない
    if (!types.includes(t.type) || t.goal_id || t.is_recurring || !t.date || t.date < since || t.date > todayKey) continue
    if (!(Number(t.amount) > 0)) continue
    const memo = (t.memo || '').trim()
    const isCard = CARD_TYPES.includes(t.type)
    const key = [isCard ? 'card' : t.type, normalizeText(memo), t.category || '', isCard ? (t.credit_card || '') : (t.asset_id || '')].join('\u0000')
    const group = groups.get(key)
    if (group) {
      group.count += 1
      if (t.date > group.date) Object.assign(group, { date: t.date, amount: Number(t.amount), memo, type: t.type })
    } else {
      groups.set(key, {
        type: t.type, memo, category: t.category || '', assetId: isCard ? '' : (t.asset_id || ''),
        cardName: isCard ? (t.credit_card || '') : '', amount: Number(t.amount), date: t.date, count: 1,
      })
    }
  }
  return [...groups.values()]
    .filter(group => group.count >= minCount)
    .sort((a, b) => b.count - a.count || b.date.localeCompare(a.date))
    .slice(0, limit)
}
