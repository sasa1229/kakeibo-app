// 「今後の支払い予定」の、買う日・支払日の計算。
// pay_method は追加画面と同じ書き方：'a:<口座id>'（口座・財布から払う）か 'c:<カード名>'（カード・後払い）。
// カード・後払いは、買った月の翌月の引き落とし日に払う（追加画面の請求月と同じ考え方）。

function pad(value) {
  return String(value).padStart(2, '0')
}

function monthKeyOf(year, monthIndex) {
  const date = new Date(year, monthIndex, 1)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

// 31日のように月にない日は、その月の末日にする
function dateInMonth(monthKey, day) {
  const [year, month] = monthKey.split('-').map(Number)
  const lastDay = new Date(year, month, 0).getDate()
  return `${monthKey}-${pad(Math.min(day, lastDay))}`
}

// 買う月（'YYYY-MM'）。日付が決まっていればその月、月だけならその月
export function buyMonth(payment) {
  if (payment.due_date) return payment.due_date.slice(0, 7)
  return payment.due_month || ''
}

// カード・後払いで払う予定なら、そのカード（サービス）を返す
export function findCard(payment, services = []) {
  const method = payment.pay_method || ''
  if (!method.startsWith('c:')) return null
  const name = method.slice(2)
  return services.find(service => service.name === name) || { name }
}

// 支払日。{ month: 'YYYY-MM', date: 'YYYY-MM-DD' か null（月しか分からない）, card: カードか null }
export function payInfo(payment, services = []) {
  const card = findCard(payment, services)
  const month = buyMonth(payment)
  if (!card) return { month, date: payment.due_date || null, card: null }
  if (!month) return { month: '', date: null, card }
  const [year, monthNumber] = month.split('-').map(Number)
  const payMonth = monthKeyOf(year, monthNumber) // monthNumber は1始まりなので、これで翌月になる
  const billingDay = Number(card.billing_day)
  const date = Number.isInteger(billingDay) && billingDay >= 1 && billingDay <= 31 ? dateInMonth(payMonth, billingDay) : null
  return { month: payMonth, date, card }
}

// 買う日を過ぎてもまだ済みになっていないか（月だけのときは、その月が終わったら）
export function isOverdue(payment, today) {
  if (payment.due_date) return payment.due_date < today
  if (payment.due_month) return payment.due_month < today.slice(0, 7)
  return false
}

// 支払日の月ごとにまとめる。月の古い順、月の中は支払日の早い順
export function groupByPayMonth(payments, services = []) {
  const groups = new Map()
  for (const payment of payments) {
    const info = payInfo(payment, services)
    const key = info.month || '9999-99'
    if (!groups.has(key)) groups.set(key, { month: key, items: [], total: 0 })
    const group = groups.get(key)
    group.items.push({ payment, info })
    group.total += Number(payment.amount) || 0
  }
  const sortKey = ({ payment, info }) => info.date || `${info.month}-99${payment.due_date || ''}`
  return [...groups.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(group => ({ ...group, items: group.items.sort((a, b) => sortKey(a).localeCompare(sortKey(b))) }))
}
