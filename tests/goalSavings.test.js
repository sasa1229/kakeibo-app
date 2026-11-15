import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateGoalSaved, goalWithdrawn, goalCurrentAmount, totalGoalSavings, goalAmount, monthSavings } from '../src/lib/goalSavings.js'

const goal = { id: 'g1', label: '旅行', keyword: '旅行' }
const transactions = [
  { type: 'saving', amount: 30000, goal_id: 'g1' },
  { type: 'saving', amount: -10000, goal_id: 'g1' }, // 口座に戻した
  { type: 'saving', amount: 5000, goal_id: null, category: '旅行' }, // 古い貯金（目標への紐づけなし）
  { type: 'saving', amount: 9999, goal_id: 'g2' },
  { type: 'expense', amount: 4000, goal_id: 'g1' }, // 貯金から直接使った
  { type: 'expense', amount: 700, goal_id: null }, // ふつうの支出
  { type: 'expense', amount: 800, goal_id: 'g2' },
]

test('貯金から直接使った金額は、その目標に紐づいた支出だけ', () => {
  assert.equal(goalWithdrawn(transactions, 'g1'), 4000)
  assert.equal(goalWithdrawn(transactions, 'g2'), 800)
  assert.equal(goalWithdrawn(transactions, 'none'), 0)
})

test('貯金額は、入金から引き出しと直接使った分を引く', () => {
  // 30,000 − 10,000 + 5,000（古い貯金）− 4,000
  assert.equal(estimateGoalSaved(goal, transactions), 21000)
})

test('取引がなければ0円', () => {
  assert.equal(estimateGoalSaved(goal, []), 0)
  assert.equal(estimateGoalSaved(goal, undefined), 0)
})

test('イベントはメモの言葉で数え、累計貯金は貯金から直接使った分を引く', () => {
  const event = { id: 'e1', is_event: true, keyword: 'USJ', label: '🎃 USJハロウィン' }
  const transactions = [
    { type: 'saving', amount: 3000, memo: 'USJ用', goal_id: null },
    { type: 'saving', amount: 2000, memo: 'その他', goal_id: null },
    { type: 'saving', amount: 1000, goal_id: 'e1' },
    { type: 'expense', amount: 500, goal_id: 'e1' },
  ]
  assert.equal(goalCurrentAmount(event, transactions), 3500)
  assert.equal(totalGoalSavings(transactions), 5500)
})

test('目標の金額は、口座を選んでいればその口座の残高、選んでいなければ手で入れた金額', () => {
  const assets = [{ id: 'a1', balance: 45000 }]
  assert.equal(goalAmount({ asset_id: 'a1', manual_amount: 999 }, assets), 45000)
  assert.equal(goalAmount({ asset_id: null, manual_amount: 20000 }, assets), 20000)
  assert.equal(goalAmount({ asset_id: 'gone', manual_amount: null }, assets), 0)
})

test('monthSavings は目標の口座への振替と以前の貯金記録を足す', () => {
  const goals = [{ id: 'g1', asset_id: 'save' }, { id: 'g2', asset_id: null }]
  const tx = [
    { type: 'transfer_in', asset_id: 'save', amount: 20000 },
    { type: 'transfer_out', asset_id: 'bank', amount: 20000 },
    { type: 'transfer_in', asset_id: 'wallet', amount: 5000 },
    { type: 'saving', amount: 3000 },
    { type: 'expense', asset_id: 'save', amount: 1000 },
  ]
  assert.equal(monthSavings(tx, goals), 23000)
  assert.equal(monthSavings(tx, []), 3000)
  assert.equal(monthSavings([], goals), 0)
})
