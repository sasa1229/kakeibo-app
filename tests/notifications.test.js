import test from 'node:test'
import assert from 'node:assert/strict'
import { PENDING_EMAIL_HOUR, buildPendingEmailNotice, budgetPeriod, buildBudgetAlerts, buildWeeklyReview, categoryLimits, jstDayStartIso, jstParts, spendingByCategory } from '../supabase/functions/_shared/notifications.js'

test('日本時間の日付・時・曜日と、その日の0時（UTC）', () => {
  assert.deepEqual(jstParts(new Date('2026-11-15T11:30:00Z')), { dateKey: '2026-11-15', hour: 20, weekday: 0 })
  assert.equal(jstDayStartIso('2026-11-15'), '2026-11-14T15:00:00.000Z')
})

test('予算の期間はカレンダー月と給料日サイクル', () => {
  assert.deepEqual(budgetPeriod({ todayKey: '2026-11-14', mode: 'calendar' }), { mode: 'calendar', periodId: '2026-11', startKey: '2026-11-01', endKey: '2026-11-30' })
  assert.deepEqual(budgetPeriod({ todayKey: '2026-11-14', mode: 'cycle', payday: 25 }), { mode: 'cycle', periodId: '2026-10-25', startKey: '2026-10-25', endKey: '2026-11-24' })
  assert.equal(budgetPeriod({ todayKey: '2026-11-25', mode: 'cycle', payday: 25 }).startKey, '2026-11-25')
})

test('期間ごとの予算を優先し、共通の値はその次', () => {
  const period = budgetPeriod({ todayKey: '2026-11-14', mode: 'calendar' })
  const limits = categoryLimits({
    period, categoryNames: ['食費', '娯楽', '健康'],
    budgetRows: [
      { category: '食費', amount: 8000 },
      { category: `__period:calendar:2026-11:${encodeURIComponent('食費')}`, amount: 10000 },
      { category: '娯楽', amount: 5000 },
      { category: `__period:calendar:2026-10:${encodeURIComponent('健康')}`, amount: 2000 },
    ],
  })
  assert.deepEqual(limits, { 食費: 10000, 娯楽: 5000 })
})

test('支出はクレカ・後払いも含め、立替の相手の分は除く', () => {
  const spending = spendingByCategory([
    { type: 'expense', category: '食費', amount: 1000, date: '2026-11-03' },
    { type: 'credit', category: '食費', amount: 3000, advance_amount: 1000, date: '2026-11-04' },
    { type: 'income', category: '食費', amount: 9999, date: '2026-11-05' },
    { type: 'expense', category: '食費', amount: 500, date: '2026-10-31' },
  ], '2026-11-01', '2026-11-30')
  assert.deepEqual(spending, { 食費: 3000 })
})

test('8割で注意、超えたら「超えた」だけを出す', () => {
  const alerts = buildBudgetAlerts({ limits: { 食費: 10000, 娯楽: 5000, 健康: 2000 }, spending: { 食費: 8500, 娯楽: 6000, 健康: 100 }, periodId: '2026-11' })
  assert.deepEqual(alerts.map(alert => alert.ref), ['2026-11:食費:80', '2026-11:娯楽:100'])
  assert.equal(alerts[0].body, '食費：残り ¥1,500（予算 ¥10,000）')
  assert.equal(alerts[1].body, '娯楽：¥1,000 超えています（予算 ¥5,000）')
})

test('週1回の振り返りは今週と先週を比べ、気を付けたいカテゴリを出す', () => {
  const review = buildWeeklyReview({
    todayKey: '2026-11-15',
    transactions: [
      { type: 'expense', category: '食費', amount: 3000, date: '2026-11-10' },
      { type: 'expense', category: '娯楽', amount: 2000, date: '2026-11-15' },
      { type: 'expense', category: '食費', amount: 4000, date: '2026-11-05' },
    ],
    limits: { 食費: 10000, 娯楽: 2000 }, spending: { 食費: 7000, 娯楽: 2500 },
  })
  assert.equal(review.body, '今週の支出 ¥5,000（先週より +¥1,000）。気を付けたいカテゴリ：娯楽')
})

test('確認待ちのお知らせは、確認が必要なものがあるときだけ', () => {
  assert.equal(PENDING_EMAIL_HOUR, 19)
  assert.equal(buildPendingEmailNotice(0), null)
  assert.equal(buildPendingEmailNotice(undefined), null)
  assert.deepEqual(buildPendingEmailNotice(3), {
    title: 'メールから検出した支払いの確認待ち', body: '3件あります。内容を確認して記録しましょう', url: '/planned-payments',
  })
})
