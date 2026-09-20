// 自動分類ルール：「メモに○○を含む → カテゴリは△△」。
// 上にあるルールから順に見て、最初に一致したものを使う。画面に依存しない純粋関数だけを置く。

export const RULE_TYPES = { expense: '支出', income: '収入' }
export const SUGGESTION_MIN_COUNT = 3
export const SUGGESTION_MIN_SHARE = 0.8
const SUGGESTION_LIMIT = 10

// 全角・半角、大文字・小文字、ひらがな・カタカナ、空白の違いを無視して比べる
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '')
}

// 明細の種別 → ルールの種別。貯金・振替・カード支払いなどはルールの対象外
export function ruleTypeOfTransaction(transaction) {
  if (transaction.type === 'income') return 'income'
  if (['expense', 'credit', 'deferred'].includes(transaction.type)) return 'expense'
  return null
}

export function sortRules(rules) {
  return [...(rules || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

export function findMatchingRule(rules, memo, type) {
  const text = normalizeText(memo)
  if (!text) return null
  return sortRules(rules).find(rule => {
    if (rule.type !== type) return false
    const keyword = normalizeText(rule.keyword)
    return keyword !== '' && text.includes(keyword)
  }) || null
}

export function isDuplicateRule(rules, keyword, type) {
  const normalized = normalizeText(keyword)
  return (rules || []).some(rule => rule.type === type && normalizeText(rule.keyword) === normalized)
}

function categoryExists(categories, type, name) {
  return (categories || []).some(category => category.type === type && category.name === name)
}

// 既存の明細にルールを当てはめたときの変更一覧（実際には更新しない）
export function planBulkApply(transactions, rules, categories) {
  const changes = []
  for (const transaction of transactions || []) {
    const type = ruleTypeOfTransaction(transaction)
    if (!type || (Number(transaction.amount) || 0) <= 0) continue // ポイント利用などのマイナス明細は除く
    const rule = findMatchingRule(rules, transaction.memo, type)
    if (!rule || rule.category === transaction.category) continue
    if (!categoryExists(categories, type, rule.category)) continue
    changes.push({ id: transaction.id, memo: transaction.memo, from: transaction.category, to: rule.category })
  }
  return changes
}

// 同じメモが同じカテゴリで繰り返し使われていれば、ルールの候補として提案する
export function suggestRules(transactions, rules, categories) {
  const groups = new Map()
  for (const transaction of transactions || []) {
    const type = ruleTypeOfTransaction(transaction)
    const memo = String(transaction.memo ?? '').trim()
    const normalized = normalizeText(memo)
    if (!type || normalized.length < 2 || !transaction.category) continue
    if ((Number(transaction.amount) || 0) <= 0) continue
    const key = `${type}:${normalized}`
    const group = groups.get(key) || { type, normalized, total: 0, categories: new Map(), spellings: new Map() }
    group.total += 1
    group.categories.set(transaction.category, (group.categories.get(transaction.category) || 0) + 1)
    group.spellings.set(memo, (group.spellings.get(memo) || 0) + 1)
    groups.set(key, group)
  }

  const suggestions = []
  for (const group of groups.values()) {
    if (group.total < SUGGESTION_MIN_COUNT) continue
    const [category, count] = [...group.categories.entries()].sort((a, b) => b[1] - a[1])[0]
    if (count / group.total < SUGGESTION_MIN_SHARE) continue
    if (!categoryExists(categories, group.type, category)) continue
    const [keyword] = [...group.spellings.entries()].sort((a, b) => b[1] - a[1])[0]
    // すでに同じメモに当たるルールがあれば提案しない
    if (findMatchingRule(rules, keyword, group.type)) continue
    suggestions.push({ keyword, type: group.type, category, count: group.total })
  }
  return suggestions.sort((a, b) => b.count - a.count).slice(0, SUGGESTION_LIMIT)
}
