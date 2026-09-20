import test from 'node:test'
import assert from 'node:assert/strict'
import { addDaysToKey, buildCardReminders, clampBillingDay, jstDateKey } from '../supabase/functions/_shared/cardReminders.js'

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
