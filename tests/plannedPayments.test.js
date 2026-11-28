import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupByPayMonth, isOverdue, payInfo } from '../src/lib/plannedPayments.js'

const services = [{ name: '楽天カード', billing_day: 27 }, { name: 'ペイディ', billing_day: 31 }]

test('口座から払う予定は、買う日がそのまま支払日', () => {
  assert.deepEqual(payInfo({ due_date: '2026-12-05', pay_method: 'a:x' }, services), { month: '2026-12', date: '2026-12-05', card: null })
  assert.deepEqual(payInfo({ due_month: '2026-12' }, services), { month: '2026-12', date: null, card: null })
})

test('カードは翌月の引き落とし日（年またぎ・月末も）', () => {
  const info = payInfo({ due_date: '2026-12-10', pay_method: 'c:楽天カード' }, services)
  assert.equal(info.date, '2027-01-27')
  assert.equal(info.card.name, '楽天カード')
  assert.equal(payInfo({ due_month: '2027-01', pay_method: 'c:ペイディ' }, services).date, '2027-02-28')
  // 引き落とし日が分からないカードは月だけ
  assert.deepEqual(payInfo({ due_date: '2026-12-10', pay_method: 'c:謎カード' }, services), { month: '2027-01', date: null, card: { name: '謎カード' } })
})

test('期限切れは買う日で判定する', () => {
  assert.equal(isOverdue({ due_date: '2026-11-27' }, '2026-11-28'), true)
  assert.equal(isOverdue({ due_date: '2026-11-28' }, '2026-11-28'), false)
  assert.equal(isOverdue({ due_month: '2026-10' }, '2026-11-28'), true)
  assert.equal(isOverdue({ due_month: '2026-11' }, '2026-11-28'), false)
})

test('支払日の月ごとにまとめて合計する', () => {
  const groups = groupByPayMonth([
    { id: 1, amount: 24000, due_date: '2026-12-10', pay_method: 'c:楽天カード' },
    { id: 2, amount: 8000, due_date: '2026-12-15' },
    { id: 3, amount: 3000, due_month: '2026-12' },
    { id: 4, amount: 1000, due_date: '2026-12-02' },
  ], services)
  assert.deepEqual(groups.map(group => [group.month, group.total]), [['2026-12', 12000], ['2027-01', 24000]])
  assert.deepEqual(groups[0].items.map(item => item.payment.id), [4, 2, 3])
})
