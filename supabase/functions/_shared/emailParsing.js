// email-webhook が受け取ったメール内容から、カード名・金額・日付を best-effort で読み取るための
// 純粋関数（Deno専用の構文を使わないので、Node側のテスト（tests/emailParsing.test.js）からも使う）。

export function pickText(payload, keys) {
  for (const key of keys) {
    const value = payload[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

export function stripHtml(html) {
  if (!html) return ''
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
}

export function guessCardName(text, cardNames) {
  const found = (cardNames || []).find(name => name && text.includes(name))
  return found || null
}

// 「ご利用金額」「お支払い金額」などの近くにある金額を優先し、なければ最初に見つかった金額を使う
export function guessAmount(text) {
  const priorityKeywords = ['ご利用金額', '利用金額', 'お支払い金額', 'ご請求金額', '合計', 'お支払い予定金額']
  const amountPattern = /[¥￥]\s?([\d,]{2,})|([\d,]{2,})\s?円/g
  const matches = [...text.matchAll(amountPattern)]
  if (matches.length === 0) return null

  for (const keyword of priorityKeywords) {
    const idx = text.indexOf(keyword)
    if (idx === -1) continue
    const nearby = matches.find(m => m.index !== undefined && Math.abs(m.index - idx) < 30)
    if (nearby) return toAmount(nearby[1] || nearby[2])
  }
  return toAmount(matches[0][1] || matches[0][2])
}

export function guessDate(text) {
  const match = text.match(/(\d{4})[/年](\d{1,2})[/月](\d{1,2})日?/)
  if (!match) return null
  const [, year, month, day] = match
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function toAmount(value) {
  if (!value) return null
  const n = parseInt(String(value).replace(/[,¥￥円]/g, ''), 10)
  return Number.isFinite(n) && n > 0 ? n : null
}
