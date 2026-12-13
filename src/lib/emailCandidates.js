// メールから検出した候補（email_payment_candidates）の仕分け。画面に依存しない純粋関数だけを置く。
//   ・定期支出（サブスクなど）と確実に一致する候補 … すでに月初に一括で記録しているので「記録不要」に分ける
//     （可能性だけのものは確認待ちに残し、「定期支出の可能性」の目印を付ける）
//   ・既存の明細と金額・日付が近い候補 … 「記録済みの可能性」の目印を付ける（自動では除外しない）
//   ・自動分類ルールに当たる候補 … 「記録する」で開く追加画面のカテゴリを先に決める
// どれも残高・明細には触れない。迷うときは「確認待ち」に残す（記録漏れより、確認の手間のほうが安全）。

import { findMatchingRule, normalizeText } from './categorizationRules.js'

// 定期支出と照らし合わせる種別（請求額のお知らせ・入金は対象外）
const RECURRING_KINDS = ['card_usage', 'bank_withdrawal']
const DUPLICATE_DAYS = 1

function dayNumber(value) {
  const time = Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`)
  return Number.isFinite(time) ? Math.round(time / 86400000) : null
}

// 定期支出（有効なもの）との照合。{ schedule, strength } か null を返す。
//   strong（確実）… 利用先の名前・金額が同じで、カードもわかる範囲で同じ。「記録不要」に分けてよい
//   weak（可能性）… 名前だけ一致（金額が違う・わからない）／同じカード・同じ金額だが名前が違う。
//                    表記ゆれ・値上げ・たまたま同額の買い物かもしれないので、確認待ちに残して目印だけ付ける
export function matchRecurringSchedule(candidate, schedules) {
  if (!RECURRING_KINDS.includes(candidate.kind)) return null
  const amount = Number(candidate.suspected_amount) || null
  const label = normalizeText(candidate.suspected_label)
  const subject = normalizeText(candidate.raw_subject)
  const card = normalizeText(candidate.suspected_card_name)

  let weak = null
  for (const schedule of schedules || []) {
    if (schedule.is_active === false) continue
    const scheduleAmount = Number(schedule.amount) || null
    const knownAmounts = amount !== null && scheduleAmount !== null
    const sameAmount = knownAmounts && amount === scheduleAmount
    const scheduleCard = normalizeText(schedule.credit_card)
    const cardConflict = Boolean(card && scheduleCard && card !== scheduleCard)

    const name = normalizeText(schedule.name)
    const nameMatches = name.length >= 2 && (
      (label.length >= 2 && (label.includes(name) || name.includes(label))) ||
      subject.includes(name)
    )
    if (nameMatches && sameAmount && !cardConflict) return { schedule, strength: 'strong' }
    if (!weak && (nameMatches || (sameAmount && card && card === scheduleCard))) weak = { schedule, strength: 'weak' }
  }
  return weak
}

// 「この利用先は定期支出」と覚えさせた利用先に当たるか。カードと利用先の名前が（表記ゆれを除いて）同じときだけ。
// 覚えさせた利用先は、金額が毎月変わるもの（電気代など）も含めて「記録不要」にする
export function learnedMerchantKey(candidate) {
  if (!RECURRING_KINDS.includes(candidate.kind)) return null
  const key = normalizeText(candidate.suspected_label)
  return key.length >= 2 ? key : null
}

export function matchLearnedMerchant(candidate, merchants) {
  const key = learnedMerchantKey(candidate)
  if (!key) return null
  const card = normalizeText(candidate.suspected_card_name)
  return (merchants || []).find(merchant => merchant.label_key === key && normalizeText(merchant.card_name) === card) || null
}

// 既存の明細に、同じ金額で日付が近いものがあれば、その明細を返す（利用日がわからない候補は照合しない）
export function findDuplicateTransaction(candidate, transactions) {
  if (!['card_usage', 'bank_withdrawal'].includes(candidate.kind)) return null
  const amount = Number(candidate.suspected_amount)
  const day = candidate.suspected_date ? dayNumber(candidate.suspected_date) : null
  if (!amount || day === null) return null
  return (transactions || []).find(transaction => {
    if (Number(transaction.amount) !== amount) return false
    const transactionDay = dayNumber(transaction.date)
    return transactionDay !== null && Math.abs(transactionDay - day) <= DUPLICATE_DAYS
  }) || null
}

// 追加画面を開く前に決めておけるカテゴリ（支出の候補で、ルールに当たり、カテゴリが存在するときだけ）
export function suggestCandidateCategory(candidate, rules, categories) {
  if (candidate.kind === 'bank_deposit' || candidate.kind === 'card_billing') return null
  const rule = findMatchingRule(rules, candidate.suspected_label || candidate.raw_subject, 'expense')
  if (!rule) return null
  return (categories || []).some(category => category.type === 'expense' && category.name === rule.category) ? rule.category : null
}

// 確認待ちを「確認が必要なもの」「定期支出と一致（記録不要）」「請求額が一致（照合済み）」に分ける。
// 確実に一致したものだけ分け、可能性があるだけのものは確認待ちに残して目印（possibleRecurring）を付ける。
// 請求額のお知らせは、アプリ内の請求額と一致したら照合済みにし、ずれたときだけ確認待ちに残す
export function triageCandidates(candidates, { schedules = [], transactions = [], billingTransactions = null, learnedMerchants = [] } = {}) {
  const review = []
  const recurring = []
  const reconciled = []
  for (const candidate of candidates || []) {
    if (billingTransactions && candidate.kind === 'card_billing' && reconcileBilling(candidate, billingTransactions).status === 'match') {
      reconciled.push({ candidate })
      continue
    }
    const learned = matchLearnedMerchant(candidate, learnedMerchants)
    if (learned) {
      recurring.push({ candidate, schedule: { name: candidate.suspected_label, learned: true }, learned })
      continue
    }
    const match = matchRecurringSchedule(candidate, schedules)
    if (match?.strength === 'strong') {
      recurring.push({ candidate, schedule: match.schedule })
      continue
    }
    review.push({
      candidate,
      duplicate: findDuplicateTransaction(candidate, transactions),
      possibleRecurring: match ? match.schedule : null,
    })
  }
  return { review, recurring, reconciled }
}

// カード会社の「今月のお支払い金額のお知らせ」と、アプリ内のそのカード・その請求月の合計を照合する。
//   status: 'match'（一致）／'diff'（ずれ。difference＝メール − アプリ）／'unknown'（照合できない）
// 請求月は引き落とし日の月（追加画面の請求月と同じ考え方）。カード名が合う後払い・クレカの明細だけを足す
export function reconcileBilling(candidate, transactions) {
  const amount = Number(candidate.suspected_amount) || 0
  const card = normalizeText(candidate.suspected_card_name)
  if (candidate.kind !== 'card_billing' || !amount || !candidate.due_date || !card) return { status: 'unknown' }
  const billingMonth = String(candidate.due_date).slice(0, 7)
  const appAmount = (transactions || [])
    .filter(transaction => (transaction.type === 'credit' || transaction.type === 'deferred' || transaction.is_credit === true)
      && String(transaction.billing_month || '').trim() === billingMonth
      && normalizeText(transaction.credit_card) === card)
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0)
  const difference = amount - appAmount
  return difference === 0 ? { status: 'match', appAmount, difference } : { status: 'diff', appAmount, difference }
}

// 「まとめて記録」できる候補を選び、そのまま保存できる明細（payload。user_id は呼び出し側で足す）を作る。
// 迷う余地がないものだけ：カード利用で、金額・利用日がわかり、登録済みのカード・後払い（引き落とし先つき）と一致し、
// 自動分類ルールでカテゴリが決まり、「記録済みかも」「定期支出かも」の目印がないもの。
// それ以外は、これまでどおり1件ずつ確認して記録する。請求月は追加画面の初期値と同じ「利用月の翌月」
export function planBatchRecords(reviewItems, { services = [], rules = [], categories = [] } = {}) {
  const plans = []
  for (const { candidate, duplicate, possibleRecurring } of reviewItems || []) {
    if (duplicate || possibleRecurring || candidate.kind !== 'card_usage') continue
    const amount = Number(candidate.suspected_amount)
    const date = String(candidate.suspected_date || '').slice(0, 10)
    if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const service = services.find(item => item.name === candidate.suspected_card_name)
    if (!service || !service.billing_asset_id || !['credit_card', 'deferred'].includes(service.kind || 'deferred')) continue
    const category = suggestCandidateCategory(candidate, rules, categories)
    if (!category) continue
    const memo = String(candidate.suspected_label || '').trim()
    if (!memo) continue
    const [year, month] = date.split('-').map(Number)
    const next = new Date(Date.UTC(year, month, 1))
    const isCard = service.kind === 'credit_card'
    plans.push({
      candidate,
      service,
      payload: {
        type: isCard ? 'credit' : 'deferred',
        ...(isCard ? { is_credit: true } : {}),
        amount, date, category, memo,
        credit_card: service.name,
        billing_month: `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`,
        is_paid: false,
        asset_id: service.billing_asset_id,
      },
    })
  }
  return plans
}

// 請求額の照合に使う明細の取得範囲。請求月（"YYYY-MM"）が、この月以降のものだけ取る。
// 引き落とし日はメール受信日の近く（前後1〜2か月）なので、3か月前から見れば足りる
export function billingSinceMonth(now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth() - 3, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

// 「記録する」でカテゴリを選んで保存したとき、その利用先を自動分類ルールとして覚えるか。覚えるなら追加するルールを返す。
// 次から追加画面のカテゴリが自動で決まり、「まとめて記録」の対象にもなる。
// 間違いを覚えないよう、次の場合だけ：カード利用の候補で、利用先の名前がわかり（2文字以上）、
// 利用者が自分でカテゴリを選び、その利用先にすでに当たるルールがなく、カテゴリが存在する。
// 既存のルールと違うカテゴリを選んだ場合は、その1回だけの例外かもしれないので、ルールは変えない
export function ruleToLearn({ kind, label, category, type = 'expense', chosenByUser, rules = [], categories = [] }) {
  if (kind !== 'card_usage' || !chosenByUser || !category) return null
  const keyword = String(label || '').trim().slice(0, 50)
  if (normalizeText(keyword).length < 2) return null
  if (findMatchingRule(rules, keyword, type)) return null
  if (!(categories || []).some(item => item.type === type && item.name === category)) return null
  const sortOrder = (rules || []).reduce((max, rule) => Math.max(max, rule.sort_order ?? 0), 0) + 1
  return { keyword, type, category, sort_order: sortOrder }
}
