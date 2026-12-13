// メール候補（email_payment_candidates）の仕分けの純粋関数。
// アプリ（src/lib/emailCandidates.js から読み込む）と Edge Function（push-notify の確認待ち通知）の両方で
// 同じ判定を使うため、依存なしの JS でここに置く。node --test からも読み込める。

// 全角・半角、大文字・小文字、ひらがな・カタカナ、空白の違いを無視して比べる
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '')
}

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

// 請求額の照合に使う明細の取得範囲。請求月（"YYYY-MM"）が、この月以降のものだけ取る。
// 引き落とし日はメール受信日の近く（前後1〜2か月）なので、3か月前から見れば足りる
export function billingSinceMonth(now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth() - 3, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
