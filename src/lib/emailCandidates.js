// メールから検出した候補（email_payment_candidates）の仕分け。画面に依存しない純粋関数だけを置く。
//   ・定期支出（サブスクなど）と確実に一致する候補 … すでに月初に一括で記録しているので「記録不要」に分ける
//     （可能性だけのものは確認待ちに残し、「定期支出の可能性」の目印を付ける）
//   ・既存の明細と金額・日付が近い候補 … 「記録済みの可能性」の目印を付ける（自動では除外しない）
//   ・自動分類ルールに当たる候補 … 「記録する」で開く追加画面のカテゴリを先に決める
// どれも残高・明細には触れない。迷うときは「確認待ち」に残す（記録漏れより、確認の手間のほうが安全）。

import { findMatchingRule, normalizeText } from './categorizationRules.js'
import {
  billingSinceMonth, findDuplicateTransaction, learnedMerchantKey, matchLearnedMerchant,
  matchRecurringSchedule, reconcileBilling, triageCandidates,
} from '../../supabase/functions/_shared/emailTriage.js'

// 仕分けの判定は Edge Function（確認待ちの通知）と共通なので、supabase/functions/_shared/emailTriage.js に置いている
export {
  billingSinceMonth, findDuplicateTransaction, learnedMerchantKey, matchLearnedMerchant,
  matchRecurringSchedule, reconcileBilling, triageCandidates,
}

// 追加画面を開く前に決めておけるカテゴリ（支出の候補で、ルールに当たり、カテゴリが存在するときだけ）
export function suggestCandidateCategory(candidate, rules, categories) {
  if (candidate.kind === 'bank_deposit' || candidate.kind === 'card_billing') return null
  const rule = findMatchingRule(rules, candidate.suspected_label || candidate.raw_subject, 'expense')
  if (!rule) return null
  return (categories || []).some(category => category.type === 'expense' && category.name === rule.category) ? rule.category : null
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

// 照合済みの請求額メールのうち、引き落とし日が過ぎて、アプリ側がまだ未払いのカード・月を拾う。
// 「引き落とし日の翌日以降に、1タップで支払い済みにする」ための候補。勝手に支払い済みにはしない
export function planCardPayments(reconciledItems, billingTransactions, today) {
  const plans = []
  for (const item of reconciledItems || []) {
    const candidate = item.candidate
    if (!candidate?.due_date || String(candidate.due_date) >= today) continue
    const card = normalizeText(candidate.suspected_card_name)
    const month = String(candidate.due_date).slice(0, 7)
    const items = (billingTransactions || []).filter(transaction =>
      !transaction.is_paid && Number(transaction.amount) > 0
      && String(transaction.billing_month || '').trim() === month
      && normalizeText(transaction.credit_card) === card)
    if (items.length === 0) continue
    plans.push({
      candidate, cardName: candidate.suspected_card_name, month, items,
      total: items.reduce((sum, transaction) => sum + Number(transaction.amount), 0),
    })
  }
  return plans
}
