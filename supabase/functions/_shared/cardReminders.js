// カード引き落とし日のリマインド判定（純粋関数）。
// Edge Function と node --test の両方から読み込めるよう、依存なしの JS で書く。

const DAY_MS = 86400000

export function jstDateKey(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function addDaysToKey(dateKey, days) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10)
}

export function clampBillingDay(year, month, billingDay) {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Math.min(Math.max(1, Number(billingDay) || 25), lastDay)
}

function formatYen(amount) {
  return `¥${Math.round(amount).toLocaleString('ja-JP')}`
}

function leadText(daysBefore) {
  if (daysBefore <= 0) return '今日'
  if (daysBefore === 1) return '明日'
  return `${daysBefore}日後`
}

// cards: [{ name, billing_day, billing_asset_id }]
// unpaid: 未払いの credit / deferred / card_credit（ポイント充当）明細 [{ type, credit_card, billing_month, amount }]
// assets: [{ id, name, balance }]
export function buildCardReminders({ todayKey, daysBefore, cards = [], unpaid = [], assets = [], fallbackBillingDay = 25 }) {
  const safeDaysBefore = Math.min(30, Math.max(0, Number(daysBefore) || 0))
  const targetKey = addDaysToKey(todayKey, safeDaysBefore)
  const [targetYear, targetMonth, targetDay] = targetKey.split('-').map(Number)
  const targetMonthKey = targetKey.slice(0, 7)

  const totals = new Map()
  for (const transaction of unpaid) {
    if (String(transaction.billing_month || '').trim() !== targetMonthKey) continue
    const name = transaction.credit_card || ''
    // ポイント充当は引き落とし額から差し引く（DBの process_card_payment と同じ扱い）
    const sign = transaction.type === 'card_credit' ? -1 : 1
    totals.set(name, (totals.get(name) || 0) + sign * (Number(transaction.amount) || 0))
  }

  const reminders = []
  for (const [name, total] of totals) {
    if (total <= 0) continue
    const card = cards.find(item => item.name === name)
    const billingDay = clampBillingDay(targetYear, targetMonth, card?.billing_day ?? fallbackBillingDay)
    if (billingDay !== targetDay) continue

    const label = name || 'クレカ・後払い'
    const asset = assets.find(item => item.id === card?.billing_asset_id)
    let body = `${formatYen(total)} が引き落とされます`
    if (asset) {
      const balance = Number(asset.balance) || 0
      body += balance < total
        ? `\n${asset.name}の残高 ${formatYen(balance)} が足りない可能性があります`
        : `\n${asset.name}の残高 ${formatYen(balance)}`
    }
    reminders.push({
      key: `card:${label}:${targetKey}`,
      title: `${leadText(safeDaysBefore)}は${label}の引き落とし日です`,
      body,
      url: '/home',
    })
  }
  return reminders
}
