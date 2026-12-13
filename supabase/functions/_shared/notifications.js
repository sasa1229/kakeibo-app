// 記録のリマインド・予算の通知・週1回の振り返りの判定（純粋関数）。
// Edge Function と node --test の両方から読み込めるよう、依存なしの JS で書く。
// 予算の期間・キー・支出の数え方は、アプリの予算画面（src/lib/budgetPeriods.js）と同じにする。

import { addDaysToKey } from './cardReminders.js'

const PERIOD_PREFIX = '__period:'
const JST_MS = 9 * 60 * 60 * 1000

export const WEEKLY_REVIEW_HOUR = 20
export const PENDING_EMAIL_HOUR = 19
export const BUDGET_ALERT_HOURS = [8, 22] // 夜中には送らない（この間の時間だけ）

export function jstParts(now = new Date()) {
  const shifted = new Date(now.getTime() + JST_MS)
  return { dateKey: shifted.toISOString().slice(0, 10), hour: shifted.getUTCHours(), weekday: shifted.getUTCDay() }
}

// その日（日本時間）の0時を UTC の ISO 文字列で返す
export function jstDayStartIso(dateKey) {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) - JST_MS).toISOString()
}

function formatYen(amount) {
  return `¥${Math.round(Math.abs(Number(amount) || 0)).toLocaleString('ja-JP')}`
}

// 予算の期間：カレンダー月、または給料日から次の給料日の前日まで
export function budgetPeriod({ todayKey, mode = 'calendar', payday = 25 }) {
  const [year, month, day] = todayKey.split('-').map(Number)
  if (mode === 'cycle') {
    const safeDay = Math.min(28, Math.max(1, Number(payday) || 25))
    const startMonth = day >= safeDay ? month : month - 1
    const start = new Date(Date.UTC(year, startMonth - 1, safeDay))
    const end = new Date(Date.UTC(year, startMonth, safeDay - 1))
    const startKey = start.toISOString().slice(0, 10)
    return { mode: 'cycle', periodId: startKey, startKey, endKey: end.toISOString().slice(0, 10) }
  }
  const monthKey = todayKey.slice(0, 7)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { mode: 'calendar', periodId: monthKey, startKey: `${monthKey}-01`, endKey: `${monthKey}-${String(lastDay).padStart(2, '0')}` }
}

// カテゴリごとの予算額（期間ごとの値を優先し、なければ共通の値）
export function categoryLimits({ budgetRows, categoryNames, period }) {
  const resolved = {}
  for (const row of budgetRows || []) {
    if (!String(row.category).startsWith(PERIOD_PREFIX)) resolved[row.category] = Number(row.amount) || 0
  }
  const prefix = `${PERIOD_PREFIX}${period.mode}:${period.periodId}:`
  for (const row of budgetRows || []) {
    const key = String(row.category)
    if (key.startsWith(prefix)) resolved[decodeURIComponent(key.slice(prefix.length))] = Number(row.amount) || 0
  }
  const limits = {}
  for (const name of categoryNames || []) {
    const limit = resolved[period.mode === 'cycle' ? `__cyc:${name}` : name] || 0
    if (limit > 0) limits[name] = limit
  }
  return limits
}

// 立替の相手の分は除き、自分の分だけを支出として数える
function spendAmount(transaction) {
  const total = Number(transaction.amount) || 0
  const advance = Number(transaction.advance_amount) || 0
  return advance > 0 && total > 0 ? Math.max(0, total - advance) : total
}

export function spendingByCategory(transactions, startKey, endKey) {
  const totals = {}
  for (const transaction of transactions || []) {
    if (!['expense', 'credit', 'deferred'].includes(transaction.type)) continue
    if (!transaction.date || transaction.date < startKey || transaction.date > endKey || !transaction.category) continue
    totals[transaction.category] = (totals[transaction.category] || 0) + spendAmount(transaction)
  }
  return totals
}

function totalSpending(transactions, startKey, endKey) {
  return Object.values(spendingByCategory(transactions, startKey, endKey)).reduce((sum, value) => sum + value, 0)
}

// 8割を使った・超えたカテゴリ。超えたときは「超えた」だけを出す
export function buildBudgetAlerts({ limits, spending, periodId }) {
  const alerts = []
  for (const [category, limit] of Object.entries(limits)) {
    const spent = spending[category] || 0
    if (spent > limit) {
      alerts.push({
        ref: `${periodId}:${category}:100`, title: '予算を超えました',
        body: `${category}：${formatYen(spent - limit)} 超えています（予算 ${formatYen(limit)}）`, url: '/home',
      })
    } else if (spent >= limit * 0.8) {
      alerts.push({
        ref: `${periodId}:${category}:80`, title: '予算の8割を使いました',
        body: `${category}：残り ${formatYen(limit - spent)}（予算 ${formatYen(limit)}）`, url: '/home',
      })
    }
  }
  return alerts
}

// 週1回の振り返り（日曜に、今週の月曜〜今日と先週を比べる）
export function buildWeeklyReview({ transactions, todayKey, limits, spending }) {
  const weekday = new Date(`${todayKey}T00:00:00Z`).getUTCDay()
  const weekStart = addDaysToKey(todayKey, -((weekday + 6) % 7))
  const thisWeek = totalSpending(transactions, weekStart, todayKey)
  const lastWeek = totalSpending(transactions, addDaysToKey(weekStart, -7), addDaysToKey(weekStart, -1))
  const diff = thisWeek - lastWeek
  const watch = Object.entries(limits)
    .map(([category, limit]) => ({ category, ratio: (spending[category] || 0) / limit }))
    .filter(item => item.ratio >= 0.8)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 3)
    .map(item => item.category)
  const compare = lastWeek > 0 || thisWeek > 0 ? `（先週より ${diff >= 0 ? '+' : '−'}${formatYen(diff)}）` : ''
  return {
    ref: todayKey, title: '今週の振り返り', url: '/home',
    body: `今週の支出 ${formatYen(thisWeek)}${compare}${watch.length ? `。気を付けたいカテゴリ：${watch.join('、')}` : ''}`,
  }
}

// 確認待ち（メールから検出した支払い）のお知らせ。確認が必要なものがないときは null（送らない）
export function buildPendingEmailNotice(count) {
  if (!count || count <= 0) return null
  return {
    title: 'メールから検出した支払いの確認待ち',
    body: `${count}件あります。内容を確認して記録しましょう`,
    url: '/planned-payments',
  }
}
