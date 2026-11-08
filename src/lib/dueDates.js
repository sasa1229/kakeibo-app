// 「毎月◯日」の日付計算。31日のように月にない日は、その月の末日として扱う。
const DAY_MS = 86400000

function dateOn(year, month, day) {
  const lastDay = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(day, lastDay))
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function diffDays(later, earlier) {
  return Math.round((later.getTime() - earlier.getTime()) / DAY_MS)
}

function validDays(days) {
  return (days || []).map(Number).filter(day => Number.isInteger(day) && day >= 1 && day <= 31)
}

// 今日以降で最初に来る日付（今日なら今日）
export function nextDate(day, today = new Date()) {
  const base = startOfDay(today)
  const thisMonth = dateOn(base.getFullYear(), base.getMonth(), day)
  return thisMonth >= base ? thisMonth : dateOn(base.getFullYear(), base.getMonth() + 1, day)
}

// 複数の「毎月◯日」のうち、一番近い日までの日数。日がなければ null
export function daysUntilNearest(days, today = new Date()) {
  const list = validDays(days)
  if (list.length === 0) return null
  const base = startOfDay(today)
  return Math.min(...list.map(day => diffDays(nextDate(day, base), base)))
}

// 今日までで一番最近の日と、次の日の間で、どこまで進んだか（0〜100）
export function periodProgress(days, today = new Date()) {
  const list = validDays(days)
  if (list.length === 0) return 0
  const base = startOfDay(today)
  const next = new Date(Math.min(...list.map(day => nextDate(day, new Date(base.getTime() + DAY_MS)).getTime())))
  const previous = new Date(Math.max(...list.map(day => {
    const candidate = dateOn(base.getFullYear(), base.getMonth(), day)
    return (candidate <= base ? candidate : dateOn(base.getFullYear(), base.getMonth() - 1, day)).getTime()
  })))
  const total = Math.max(1, diffDays(next, previous))
  return Math.min(100, Math.round(diffDays(base, previous) / total * 100))
}

export function isDueToday(day, today = new Date()) {
  if (!day) return false
  return diffDays(nextDate(day, today), startOfDay(today)) === 0
}

// 給料日の入力を保存できる形に整える（日が正しいものだけ残す）
export function normalizeExtraPaydays(extras) {
  return (Array.isArray(extras) ? extras : [])
    .map(extra => ({ name: String(extra?.name ?? '').trim().slice(0, 20), day: Number(extra?.day) }))
    .filter(extra => Number.isInteger(extra.day) && extra.day >= 1 && extra.day <= 31)
}
