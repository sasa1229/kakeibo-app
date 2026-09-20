// サブスク・定期支出の対象月と集計。
// 支払日は持たず、対象月に入った時点で1日付の明細として自動記録する
// （記録処理は DB 関数 apply_due_recurring が行う）。

function toMonthIndex(monthKey) {
  const [year, month] = String(monthKey).split('-').map(Number)
  return year * 12 + (month - 1)
}

export function monthKeyOf(value) {
  const date = new Date(value)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function scheduleInterval(schedule) {
  return Math.max(1, Number(schedule?.payment_months) || 1)
}

// 最初の対象月。start_month がない古いデータは、最終記録月・作成月の順で代用する
export function scheduleStartMonth(schedule) {
  return schedule.start_month || schedule.last_paid_month || monthKeyOf(schedule.created_at)
}

export function isScheduleDueInMonth(schedule, monthKey) {
  const diff = toMonthIndex(monthKey) - toMonthIndex(scheduleStartMonth(schedule))
  return diff >= 0 && diff % scheduleInterval(schedule) === 0
}

// 1か月あたりの金額（年払いなどは月割り）
export function monthlyAmount(schedule) {
  return (Number(schedule.amount) || 0) / scheduleInterval(schedule)
}

export function scheduleIntervalLabel(schedule) {
  const interval = scheduleInterval(schedule)
  if (interval === 1) return '毎月'
  if (interval === 12) return '年1回'
  return `${interval}か月ごと`
}

export function summarizeSubscriptions(schedules) {
  const active = (schedules || []).filter(schedule => schedule.is_active !== false)
  const monthly = Math.round(active.reduce((sum, schedule) => sum + monthlyAmount(schedule), 0))
  const byCategory = {}
  for (const schedule of active) {
    const name = schedule.category || 'カテゴリなし'
    byCategory[name] = (byCategory[name] || 0) + monthlyAmount(schedule)
  }
  return {
    count: active.length,
    monthly,
    yearly: monthly * 12,
    categories: Object.entries(byCategory)
      .map(([name, amount]) => ({ name, amount: Math.round(amount) }))
      .sort((a, b) => b.amount - a.amount),
  }
}

// 指定月に記録される合計（月割りではなく実際の請求額）
export function dueTotalForMonth(schedules, monthKey) {
  return (schedules || [])
    .filter(schedule => schedule.is_active !== false && isScheduleDueInMonth(schedule, monthKey))
    .reduce((sum, schedule) => sum + (Number(schedule.amount) || 0), 0)
}

export function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function previousMonthKey(date = new Date()) {
  return currentMonthKey(new Date(date.getFullYear(), date.getMonth() - 1, 1))
}
