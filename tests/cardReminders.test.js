import test from 'node:test'
import assert from 'node:assert/strict'
import { addDaysToKey, buildCardReminders, clampBillingDay, jstDateKey, mergeCardSettings } from '../supabase/functions/_shared/cardReminders.js'

const cards = [
  { name: '楽天カード', billing_day: 27, billing_asset_id: 'bank' },
  { name: '月末カード', billing_day: 31, billing_asset_id: null },
]
const assets = [{ id: 'bank', name: '生活口座', balance: 50000 }]
const unpaid = [
  { credit_card: '楽天カード', billing_month: '2026-09', amount: 30000 },
  { credit_card: '楽天カード', billing_month: '2026-09', amount: 12345 },
  { credit_card: '楽天カード', billing_month: '2026-10', amount: 9999 },
]

test('日本時間の日付を返す', () => {
  assert.equal(jstDateKey(new Date('2026-09-23T16:00:00Z')), '2026-09-24')
  assert.equal(jstDateKey(new Date('2026-09-23T14:59:00Z')), '2026-09-23')
})

test('日付の加算は月またぎ・年またぎに対応する', () => {
  assert.equal(addDaysToKey('2026-09-28', 5), '2026-10-03')
  assert.equal(addDaysToKey('2026-12-30', 3), '2027-01-02')
})

test('引き落とし日が31日のカードは短い月の末日に丸める', () => {
  assert.equal(clampBillingDay(2026, 9, 31), 30)
  assert.equal(clampBillingDay(2027, 2, 31), 28)
})

test('設定日数前にだけ、その請求月の合計を通知する', () => {
  const result = buildCardReminders({ todayKey: '2026-09-24', daysBefore: 3, cards, unpaid, assets })
  assert.equal(result.length, 1)
  assert.equal(result[0].title, '3日後は楽天カードの引き落とし日です')
  assert.match(result[0].body, /¥42,345/)
  assert.match(result[0].body, /生活口座の残高 ¥50,000/)
  assert.doesNotMatch(result[0].body, /足りない/)
})

test('前後の日は通知しない', () => {
  assert.equal(buildCardReminders({ todayKey: '2026-09-23', daysBefore: 3, cards, unpaid, assets }).length, 0)
  assert.equal(buildCardReminders({ todayKey: '2026-09-25', daysBefore: 3, cards, unpaid, assets }).length, 0)
})

test('引き落とし口座の残高が足りなければ警告する', () => {
  const result = buildCardReminders({
    todayKey: '2026-09-26', daysBefore: 1, cards,
    unpaid, assets: [{ id: 'bank', name: '生活口座', balance: 10000 }],
  })
  assert.equal(result[0].title, '明日は楽天カードの引き落とし日です')
  assert.match(result[0].body, /足りない可能性/)
})

test('当日通知（0日前）に対応する', () => {
  const result = buildCardReminders({ todayKey: '2026-09-27', daysBefore: 0, cards, unpaid, assets })
  assert.equal(result[0].title, '今日は楽天カードの引き落とし日です')
})

test('カード未登録の明細は支払日設定にフォールバックする', () => {
  const result = buildCardReminders({
    todayKey: '2026-09-22', daysBefore: 3, cards: [], assets: [], fallbackBillingDay: 25,
    unpaid: [{ credit_card: null, billing_month: '2026-09', amount: 8000 }],
  })
  assert.equal(result[0].title, '3日後はクレカ・後払いの引き落とし日です')
})

test('請求月が月をまたぐ場合と月末丸めを判定する', () => {
  const result = buildCardReminders({
    todayKey: '2026-09-27', daysBefore: 3, cards,
    unpaid: [{ credit_card: '月末カード', billing_month: '2026-09', amount: 5000 }],
  })
  assert.equal(result.length, 1)
  assert.equal(result[0].key, 'card:月末カード:2026-09-30')
})

test('合計が0円以下の請求は通知しない', () => {
  const result = buildCardReminders({
    todayKey: '2026-09-24', daysBefore: 3, cards, assets,
    unpaid: [
      { credit_card: '楽天カード', billing_month: '2026-09', amount: 1000 },
      { credit_card: '楽天カード', billing_month: '2026-09', amount: -1000 },
    ],
  })
  assert.equal(result.length, 0)
})

test('ポイント充当（card_credit）は引き落とし額から差し引く', () => {
  const result = buildCardReminders({
    todayKey: '2026-09-24', daysBefore: 3, cards, assets,
    unpaid: [
      { type: 'credit', credit_card: '楽天カード', billing_month: '2026-09', amount: 30000 },
      { type: 'card_credit', credit_card: '楽天カード', billing_month: '2026-09', amount: 2000 },
    ],
  })
  assert.match(result[0].body, /¥28,000/)
})

test('カードごとの引き落とし日で判定する', () => {
  const services = [
    { name: 'Aカード', billing_day: 10, billing_asset_id: null },
    { name: 'Bカード', billing_day: 27, billing_asset_id: null },
  ]
  const entries = [
    { credit_card: 'Aカード', billing_month: '2026-11', amount: 1000 },
    { credit_card: 'Bカード', billing_month: '2026-11', amount: 2000 },
  ]
  const result = buildCardReminders({ todayKey: '2026-11-07', daysBefore: 3, cards: mergeCardSettings(services), unpaid: entries, assets: [], fallbackBillingDay: 26 })
  assert.deepEqual(result.map(item => item.key), ['card:Aカード:2026-11-10'])
})

test('カードの設定を優先し、未設定は以前のクレカ登録で補う', () => {
  const merged = mergeCardSettings(
    [{ name: 'A', billing_day: 10, billing_asset_id: null }, { name: 'B', billing_day: null, billing_asset_id: 'x' }],
    [{ name: 'A', billing_day: 20, billing_asset_id: 'y' }, { name: 'C', billing_day: 5, billing_asset_id: 'z' }],
  )
  assert.deepEqual(merged.find(card => card.name === 'A'), { name: 'A', billing_day: 10, billing_asset_id: 'y' })
  assert.deepEqual(merged.find(card => card.name === 'B'), { name: 'B', billing_day: null, billing_asset_id: 'x' })
  assert.equal(merged.find(card => card.name === 'C').billing_day, 5)
})

test('カードに口座がなくても、明細の引き落とし先が1つなら残高を出す', () => {
  const bank = { id: 'bank', name: '生活口座', balance: 500 }
  const base = { todayKey: '2026-11-23', daysBefore: 3, cards: [], assets: [bank], fallbackBillingDay: 26 }
  const one = buildCardReminders({ ...base, unpaid: [{ credit_card: 'A', billing_month: '2026-11', amount: 1000, asset_id: 'bank' }] })
  assert.match(one[0].body, /生活口座の残高 ¥500 が足りない可能性/)
  const two = buildCardReminders({ ...base, unpaid: [
    { credit_card: 'A', billing_month: '2026-11', amount: 1000, asset_id: 'bank' },
    { credit_card: 'A', billing_month: '2026-11', amount: 1000, asset_id: 'other' },
  ] })
  assert.doesNotMatch(two[0].body, /残高/)
})

test('引き落とし日が未設定のカードは通知しない', () => {
  const result = buildCardReminders({
    todayKey: '2026-11-23', daysBefore: 3, assets: [], fallbackBillingDay: 26,
    cards: [{ name: '未設定カード', billing_day: null, billing_asset_id: null }],
    unpaid: [{ credit_card: '未設定カード', billing_month: '2026-11', amount: 1000 }],
  })
  assert.equal(result.length, 0)
})
