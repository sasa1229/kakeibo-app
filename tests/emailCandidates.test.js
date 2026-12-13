import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ruleToLearn, billingSinceMonth, planBatchRecords, findDuplicateTransaction, learnedMerchantKey, matchLearnedMerchant, matchRecurringSchedule, reconcileBilling, suggestCandidateCategory, triageCandidates } from '../src/lib/emailCandidates.js'

const schedules = [
  { id: 's1', name: 'Netflix', amount: 1490, credit_card: '三井住友カード', is_active: true },
  { id: 's2', name: 'ジム', amount: 8000, credit_card: null, is_active: true },
  { id: 's3', name: '昔のサービス', amount: 500, credit_card: '三井住友カード', is_active: false },
]
const usage = (extra = {}) => ({ id: 'c', kind: 'card_usage', suspected_card_name: '三井住友カード', suspected_label: 'NETFLIX.COM', suspected_amount: 1490, suspected_date: '2026-12-12', raw_subject: 'ご利用のお知らせ', ...extra })

const strength = (candidate) => matchRecurringSchedule(candidate, schedules)?.strength ?? null

test('名前・金額・カードが同じなら確実（大文字小文字・全角半角は無視）', () => {
  assert.equal(matchRecurringSchedule(usage(), schedules)?.schedule.id, 's1')
  assert.equal(strength(usage()), 'strong')
  assert.equal(strength(usage({ suspected_label: 'ＮＥＴＦＬＩＸ' })), 'strong')
})

test('金額が違う・わからない場合は名前が同じでも「可能性」止まり', () => {
  assert.equal(strength(usage({ suspected_amount: 2000 })), 'weak')
  assert.equal(strength(usage({ suspected_amount: null })), 'weak')
})

test('名前が同じでもカードが違えば確実とはしない', () => {
  assert.equal(strength(usage({ suspected_card_name: '楽天カード' })), 'weak')
})

test('名前が違っても同じカード・同じ金額なら「可能性」止まり（たまたま同額の買い物を隠さない）', () => {
  assert.equal(strength(usage({ suspected_label: 'ABC' })), 'weak')
  assert.equal(strength(usage({ suspected_label: 'ABC', suspected_card_name: '楽天カード' })), null)
})

test('無効な定期支出・請求額・入金は対象外', () => {
  assert.equal(strength(usage({ suspected_label: '昔のサービス', suspected_amount: 500 })), null)
  assert.equal(strength(usage({ kind: 'card_billing' })), null)
  assert.equal(strength(usage({ kind: 'bank_deposit' })), null)
})

test('短すぎる名前では一致させない', () => {
  assert.equal(matchRecurringSchedule(usage({ suspected_label: 'A', suspected_amount: 100, suspected_card_name: null }), [{ name: 'A', amount: 100 }]), null)
})

test('既存の明細と同額・前後1日なら重複の可能性', () => {
  const transactions = [{ id: 't1', amount: 3200, date: '2026-12-11' }, { id: 't2', amount: 3200, date: '2026-12-01' }]
  const candidate = usage({ suspected_label: '店', suspected_amount: 3200, suspected_date: '2026-12-12' })
  assert.equal(findDuplicateTransaction(candidate, transactions)?.id, 't1')
  assert.equal(findDuplicateTransaction({ ...candidate, suspected_date: '2026-12-14' }, transactions), null)
  assert.equal(findDuplicateTransaction({ ...candidate, suspected_date: null }, transactions), null)
  assert.equal(findDuplicateTransaction({ ...candidate, suspected_amount: null }, transactions), null)
})

test('仕分け：確実な一致だけ分け、可能性は残して目印、重複も目印', () => {
  const normal = usage({ id: 'n', suspected_label: '店', suspected_amount: 3200, suspected_card_name: null })
  const maybe = usage({ id: 'm', suspected_amount: 1600 })
  const result = triageCandidates([usage(), normal, maybe], { schedules, transactions: [{ id: 't', amount: 3200, date: '2026-12-12' }] })
  assert.deepEqual(result.recurring.map(item => item.candidate.id), ['c'])
  assert.deepEqual(result.review.map(item => item.candidate.id), ['n', 'm'])
  assert.equal(result.review[0].duplicate.id, 't')
  assert.equal(result.review[0].possibleRecurring, null)
  assert.equal(result.review[1].possibleRecurring.id, 's1')
})

test('カテゴリはルールに当たり、カテゴリが存在するときだけ', () => {
  const rules = [{ keyword: 'セブン', type: 'expense', category: 'コンビニ', sort_order: 0 }]
  const categories = [{ type: 'expense', name: 'コンビニ' }]
  assert.equal(suggestCandidateCategory(usage({ suspected_label: 'セブンイレブン' }), rules, categories), 'コンビニ')
  assert.equal(suggestCandidateCategory(usage({ suspected_label: 'セブンイレブン' }), rules, []), null)
  assert.equal(suggestCandidateCategory(usage({ kind: 'bank_deposit', suspected_label: 'セブン' }), rules, categories), null)
})

test('請求額メールとアプリ内の請求額を照合する', () => {
  const billing = { kind: 'card_billing', suspected_card_name: '三井住友カード', suspected_amount: 12100, due_date: '2026-12-10' }
  const transactions = [
    { type: 'credit', amount: 10000, billing_month: '2026-12', credit_card: '三井住友カード' },
    { type: 'credit', amount: 2500, billing_month: '2026-12', credit_card: '三井住友カード', is_paid: false },
    { type: 'credit', amount: -400, billing_month: '2026-12', credit_card: '三井住友カード' },
    { type: 'credit', amount: 999, billing_month: '2027-01', credit_card: '三井住友カード' },
    { type: 'credit', amount: 999, billing_month: '2026-12', credit_card: '楽天カード' },
    { type: 'expense', amount: 999, billing_month: '2026-12', credit_card: '三井住友カード' },
  ]
  assert.deepEqual(reconcileBilling(billing, transactions), { status: 'match', appAmount: 12100, difference: 0 })
  assert.deepEqual(reconcileBilling({ ...billing, suspected_amount: 13000 }, transactions), { status: 'diff', appAmount: 12100, difference: 900 })
  assert.equal(reconcileBilling({ ...billing, due_date: null }, transactions).status, 'unknown')
  assert.equal(reconcileBilling({ ...billing, kind: 'card_usage' }, transactions).status, 'unknown')
})

test('仕分け：請求額が一致したものは照合済み、ずれたものは確認待ちに残す', () => {
  const tx = [{ type: 'credit', amount: 12100, billing_month: '2026-12', credit_card: '三井住友カード' }]
  const billing = (id, amount) => ({ id, kind: 'card_billing', suspected_card_name: '三井住友カード', suspected_amount: amount, due_date: '2026-12-10' })
  const result = triageCandidates([billing('ok', 12100), billing('ng', 13000)], { billingTransactions: tx })
  assert.deepEqual(result.reconciled.map(item => item.candidate.id), ['ok'])
  assert.deepEqual(result.review.map(item => item.candidate.id), ['ng'])
})

test('覚えた利用先：カードと利用先の名前が同じなら、金額が違っても記録不要に分ける', () => {
  const merchants = [{ id: 'm1', card_name: '三井住友カード', label_key: 'ｋｅｃｏ'.normalize('NFKC').toLowerCase() }]
  const electric = usage({ suspected_label: 'KECO', suspected_amount: 7421 })
  assert.equal(learnedMerchantKey(electric), 'keco')
  assert.equal(matchLearnedMerchant(electric, merchants)?.id, 'm1')
  // カードが違う・名前が違う・請求額・入金は対象外
  assert.equal(matchLearnedMerchant(usage({ suspected_label: 'KECO', suspected_card_name: '楽天カード' }), merchants), null)
  assert.equal(matchLearnedMerchant(usage({ suspected_label: 'KECO2' }), merchants), null)
  assert.equal(matchLearnedMerchant(usage({ suspected_label: 'KECO', kind: 'card_billing' }), merchants), null)
  const result = triageCandidates([electric, usage({ id: 'x', suspected_label: '店', suspected_amount: 500 })], { learnedMerchants: merchants })
  assert.equal(result.recurring.length, 1)
  assert.equal(result.recurring[0].schedule.learned, true)
  assert.deepEqual(result.review.map(item => item.candidate.id), ['x'])
})

test('まとめて記録：迷う余地のない候補だけを、記録できる形にする', () => {
  const services = [
    { name: '三井住友カード', kind: 'credit_card', billing_asset_id: 'a1' },
    { name: 'ペイディ', kind: 'deferred', billing_asset_id: 'a2' },
    { name: '引き落とし先なし', kind: 'credit_card', billing_asset_id: null },
  ]
  const rules = [{ keyword: 'セブン', type: 'expense', category: 'コンビニ', sort_order: 0 }]
  const categories = [{ type: 'expense', name: 'コンビニ' }]
  const base = { kind: 'card_usage', suspected_card_name: '三井住友カード', suspected_label: 'セブンイレブン', suspected_amount: 480, suspected_date: '2026-12-31' }
  const item = (extra = {}, flags = {}) => ({ candidate: { id: 'c', ...base, ...extra }, duplicate: null, possibleRecurring: null, ...flags })
  const plan = (items) => planBatchRecords(items, { services, rules, categories })

  const [credit] = plan([item()])
  assert.deepEqual(credit.payload, {
    type: 'credit', is_credit: true, amount: 480, date: '2026-12-31', category: 'コンビニ', memo: 'セブンイレブン',
    credit_card: '三井住友カード', billing_month: '2027-01', is_paid: false, asset_id: 'a1',
  })
  const [deferred] = plan([item({ suspected_card_name: 'ペイディ', suspected_date: '2026-12-13' })])
  assert.equal(deferred.payload.type, 'deferred')
  assert.equal('is_credit' in deferred.payload, false)
  assert.equal(deferred.payload.billing_month, '2027-01')

  // 対象外：ルールに当たらない・金額/日付なし・未登録カード・引き落とし先なし・請求額・目印つき
  assert.equal(plan([item({ suspected_label: '謎の店' })]).length, 0)
  assert.equal(plan([item({ suspected_amount: null })]).length, 0)
  assert.equal(plan([item({ suspected_date: null })]).length, 0)
  assert.equal(plan([item({ suspected_card_name: '楽天カード' })]).length, 0)
  assert.equal(plan([item({ suspected_card_name: '引き落とし先なし' })]).length, 0)
  assert.equal(plan([item({ kind: 'card_billing' })]).length, 0)
  assert.equal(plan([item({}, { duplicate: { id: 't' } })]).length, 0)
  assert.equal(plan([item({}, { possibleRecurring: { name: 'x' } })]).length, 0)
})

test('請求額の照合に使う明細は、3か月前の月初から（年またぎも）', () => {
  assert.equal(billingSinceMonth(new Date(2026, 11, 13)), '2026-09')
  assert.equal(billingSinceMonth(new Date(2027, 1, 5)), '2026-11')
})

test('カテゴリの自動学習：自分で選んだカード利用だけ、ルールがなければ覚える', () => {
  const categories = [{ type: 'expense', name: '食費' }, { type: 'expense', name: '日用品' }]
  const rules = [{ keyword: 'セブン', type: 'expense', category: '食費', sort_order: 3 }]
  const base = { kind: 'card_usage', label: 'ローソン', category: '食費', chosenByUser: true, rules, categories }
  assert.deepEqual(ruleToLearn(base), { keyword: 'ローソン', type: 'expense', category: '食費', sort_order: 4 })
  // 自分で選んでいない（初期値のまま）・カード利用以外・短すぎる利用先・カテゴリなしは覚えない
  assert.equal(ruleToLearn({ ...base, chosenByUser: false }), null)
  assert.equal(ruleToLearn({ ...base, kind: 'bank_withdrawal' }), null)
  assert.equal(ruleToLearn({ ...base, label: 'A' }), null)
  assert.equal(ruleToLearn({ ...base, label: '' }), null)
  assert.equal(ruleToLearn({ ...base, category: '' }), null)
  assert.equal(ruleToLearn({ ...base, category: '存在しない' }), null)
  // すでに当たるルールがあれば、別のカテゴリを選んでも変えない
  assert.equal(ruleToLearn({ ...base, label: 'セブンイレブン', category: '日用品' }), null)
})

test('planCardPayments: 引き落とし日が過ぎた未払いのカード・月だけ拾う', async () => {
  const { planCardPayments } = await import('../src/lib/emailCandidates.js')
  const reconciled = [{ candidate: { id: 'a', suspected_card_name: '楽天カード', due_date: '2026-12-10' } },
    { candidate: { id: 'b', suspected_card_name: '三井', due_date: '2026-12-20' } }]
  const txs = [
    { id: 1, amount: 1000, credit_card: '楽天カード', billing_month: '2026-12', is_paid: false },
    { id: 2, amount: 500, credit_card: '楽天カード', billing_month: '2026-12', is_paid: true },
    { id: 3, amount: 700, credit_card: '三井', billing_month: '2026-12', is_paid: false },
  ]
  const plans = planCardPayments(reconciled, txs, '2026-12-11')
  assert.equal(plans.length, 1)
  assert.equal(plans[0].total, 1000)
  assert.equal(planCardPayments(reconciled, txs, '2026-12-10').length, 0)
})
