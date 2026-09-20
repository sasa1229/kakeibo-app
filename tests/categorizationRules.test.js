import test from 'node:test'
import assert from 'node:assert/strict'
import {
  findMatchingRule,
  isDuplicateRule,
  normalizeText,
  planBulkApply,
  suggestRules,
} from '../src/lib/categorizationRules.js'

const categories = [
  { name: '食費', type: 'expense' },
  { name: '交通費', type: 'expense' },
  { name: '日用品', type: 'expense' },
  { name: '副収入', type: 'income' },
]
const rules = [
  { id: 'r2', keyword: 'セブン', type: 'expense', category: '食費', sort_order: 2 },
  { id: 'r1', keyword: 'セブン銀行', type: 'expense', category: '日用品', sort_order: 1 },
  { id: 'r3', keyword: 'フリマ', type: 'income', category: '副収入', sort_order: 3 },
]

test('全角半角・大文字小文字・かな・空白の違いを無視する', () => {
  assert.equal(normalizeText('ＳＥＶＥＮ　Ｉｎｃ'), 'seveninc')
  assert.equal(normalizeText('ﾛｰｿﾝ'), normalizeText('ろーそん'))
  assert.equal(normalizeText(null), '')
})

test('メモにキーワードを含めば一致する（部分一致）', () => {
  assert.equal(findMatchingRule(rules, 'コンビニ セブンイレブン 新宿', 'expense').category, '食費')
  assert.equal(findMatchingRule(rules, 'ｾﾌﾞﾝ', 'expense').category, '食費')
  assert.equal(findMatchingRule(rules, 'ローソン', 'expense'), null)
  assert.equal(findMatchingRule(rules, '', 'expense'), null)
})

test('並び順（sort_order）が上のルールが優先される', () => {
  assert.equal(findMatchingRule(rules, 'セブン銀行 ATM', 'expense').category, '日用品')
})

test('収入と支出は別々に判定する', () => {
  assert.equal(findMatchingRule(rules, 'フリマ売上', 'income').category, '副収入')
  assert.equal(findMatchingRule(rules, 'フリマ売上', 'expense'), null)
})

test('同じキーワードの重複を見つける', () => {
  assert.equal(isDuplicateRule(rules, ' ｾﾌﾞﾝ ', 'expense'), true)
  assert.equal(isDuplicateRule(rules, 'セブン', 'income'), false)
})

test('過去の明細への一括適用は、変わるものだけを返し対象外を除く', () => {
  const transactions = [
    { id: 't1', type: 'expense', amount: 500, category: '日用品', memo: 'セブンイレブン' },
    { id: 't2', type: 'expense', amount: 300, category: '食費', memo: 'セブン' },
    { id: 't3', type: 'credit', amount: 800, category: '日用品', memo: 'セブン' },
    { id: 't4', type: 'deferred', amount: -500, category: 'ポイント利用', memo: 'セブン' },
    { id: 't5', type: 'saving', amount: 1000, category: '貯金', memo: 'セブン' },
    { id: 't6', type: 'income', amount: 900, category: '給料', memo: 'フリマ' },
    { id: 't7', type: 'expense', amount: 100, category: '食費', memo: 'ローソン' },
  ]
  const changes = planBulkApply(transactions, rules, categories)
  assert.deepEqual(changes.map(change => [change.id, change.to]), [['t1', '食費'], ['t3', '食費'], ['t6', '副収入']])
})

test('存在しないカテゴリへ変える一括適用はしない', () => {
  const stale = [{ id: 'x', keyword: 'セブン', type: 'expense', category: '削除済み', sort_order: 1 }]
  const changes = planBulkApply([{ id: 't1', type: 'expense', amount: 500, category: '日用品', memo: 'セブン' }], stale, categories)
  assert.equal(changes.length, 0)
})

test('同じメモが同じカテゴリで3回以上あればルールを提案する', () => {
  const transactions = [
    ...Array.from({ length: 4 }, (_, index) => ({ id: `m${index}`, type: 'expense', amount: 200, category: '交通費', memo: index === 0 ? 'ＪＲ' : 'JR' })),
    ...Array.from({ length: 2 }, (_, index) => ({ id: `n${index}`, type: 'expense', amount: 200, category: '食費', memo: 'ランチ' })),
    { id: 'p1', type: 'expense', amount: 200, category: '食費', memo: 'パン' },
    { id: 'p2', type: 'expense', amount: 200, category: '食費', memo: 'パン' },
    { id: 'p3', type: 'expense', amount: 200, category: '日用品', memo: 'パン' },
  ]
  const suggestions = suggestRules(transactions, [], categories)
  assert.equal(suggestions.length, 1)
  assert.deepEqual(suggestions[0], { keyword: 'JR', type: 'expense', category: '交通費', count: 4 })
})

test('カテゴリがばらつくメモや、すでにルールがあるメモは提案しない', () => {
  const mixed = [
    { id: '1', type: 'expense', amount: 100, category: '食費', memo: 'マウス' },
    { id: '2', type: 'expense', amount: 100, category: '日用品', memo: 'マウス' },
    { id: '3', type: 'expense', amount: 100, category: '食費', memo: 'マウス' },
  ]
  assert.equal(suggestRules(mixed, [], categories).length, 0)
  const covered = Array.from({ length: 3 }, (_, index) => ({ id: `${index}`, type: 'expense', amount: 100, category: '食費', memo: 'セブンイレブン' }))
  assert.equal(suggestRules(covered, rules, categories).length, 0)
})
