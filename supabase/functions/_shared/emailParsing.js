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

// ---- メールの種別判定 -------------------------------------------------------
// 送信元・件名・本文から「何のメールか」を判定し、わかった項目だけを返す。
// 対応外のメール（認証コード・お知らせ・キャンペーンなど）は null を返し、保存しない。
//   card_usage      … クレカ・電子マネー・後払い（ペイディ）の利用通知（金額あり）
//   card_billing    … クレカの支払い金額のお知らせ（今月の請求額と引き落とし日）
//   bank_deposit    … 銀行の入金通知（金額が書かれていないメールが多い）
//   bank_withdrawal … 銀行の出金・振込・デビット引落とし通知

const SKIP_SUBJECT = /認証コード|注意喚起|ご注意|偽メール|メンテナンス|キャンペーン|一定金額到達|利用枠|ご案内|アンケート/

function normalize(text) {
  return String(text || '').normalize('NFKC')
}

function line(text, label) {
  const match = text.match(new RegExp(`${label}\\s*[:：]\\s*([^\\n]+)`))
  return match ? match[1].trim() : ''
}

function toIsoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function jstToday(now) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

// 「2026/12/10」「2026年12月10日」から日付を取り出す
function dateIn(text) {
  const match = text.match(/(\d{4})[/年.-](\d{1,2})[/月.-](\d{1,2})/)
  return match ? toIsoDate(match[1], match[2], match[3]) : null
}

// 「12,100円」「720.00 JPY」を整数の円にする。外貨（USDなど）は為替が決まらないので null
function yenIn(text) {
  const match = String(text || '').match(/([\d,]+(?:\.\d+)?)\s*(円|JPY)/i)
  if (!match) return null
  const n = Math.round(parseFloat(match[1].replace(/,/g, '')))
  return Number.isFinite(n) && n > 0 ? n : null
}

// 月日だけ書かれた支払日に年を補う（過去すぎる日付は翌年とみなす）
function resolveDueDate(month, day, now) {
  const today = jstToday(now)
  const year = Number(today.slice(0, 4))
  const candidate = toIsoDate(year, month, day)
  const limit = new Date(now.getTime() + 9 * 60 * 60 * 1000 - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return candidate < limit ? toIsoDate(year + 1, month, day) : candidate
}

export function classifyEmail({ subject = '', from = '', body = '', now = new Date() } = {}) {
  const s = normalize(subject)
  const f = String(from || '').toLowerCase()
  const b = normalize(body)
  const today = jstToday(now)
  if (SKIP_SUBJECT.test(s)) return null

  // 三井住友カード：利用通知
  if (f.includes('vpass.ne.jp') && s.includes('ご利用のお知らせ')) {
    return {
      kind: 'card_usage',
      cardName: line(b, 'ご利用カード') || '三井住友カード',
      label: line(b, '利用先') || null,
      amount: yenIn(line(b, '利用金額')),
      date: dateIn(line(b, '利用日')) || today,
    }
  }
  // 三井住友カード：今月のお支払い金額のお知らせ
  if (f.includes('vpass.ne.jp') && s.includes('お支払い金額のお知らせ')) {
    const due = b.match(/支払日\s*(\d{1,2})月(\d{1,2})日/)
    const amount = b.match(/お支払い金額\s*([\d,]+)\s*円/)
    return {
      kind: 'card_billing',
      cardName: '三井住友カード',
      label: null,
      amount: amount ? yenIn(`${amount[1]}円`) : null,
      date: today,
      dueDate: due ? resolveDueDate(due[1], due[2], now) : null,
    }
  }
  // VポイントPay：利用通知
  if (s.includes('VポイントPay') && s.includes('ご利用のお知らせ')) {
    return { kind: 'card_usage', cardName: 'VポイントPay', label: line(b, '利用先') || null, amount: yenIn(line(b, '利用金額')), date: today }
  }
  // ドコモSMTBネット銀行
  if (f.includes('netbk.co.jp')) {
    const bank = 'ドコモSMTBネット銀行'
    if (s.includes('デビットカード')) {
      const currency = line(b, '利用通貨')
      const amount = line(b, '利用金額')
      return {
        kind: 'bank_withdrawal', cardName: bank, label: line(b, '利用加盟店') || 'デビットカード',
        amount: currency && currency !== 'JPY' ? null : yenIn(`${amount.replace(/円$/, '')}円`),
        date: dateIn(line(b, '利用日')) || today,
      }
    }
    if (s.includes('入金')) return { kind: 'bank_deposit', cardName: bank, label: s.replace(/のお知らせ$/, ''), amount: null, date: dateIn(b) || today }
    if (s.includes('出金')) return { kind: 'bank_withdrawal', cardName: bank, label: line(b, 'サービス名') || null, amount: null, date: dateIn(b) || today }
    return null
  }
  // 北國銀行・北陸銀行
  if (f.includes('hokkokubank.co.jp') || f.includes('hokugin.co.jp')) {
    const bank = f.includes('hokkokubank') ? '北國銀行' : '北陸銀行'
    const amountMatch = b.match(/金額\s*[:：]?\s*([\d,]+)\s*円/)
    const amount = amountMatch ? yenIn(`${amountMatch[1]}円`) : null
    const date = dateIn((b.match(/(?:依頼日時|取引日|日時)\s*[:：]?\s*([^\n]+)/) || [])[1] || '') || dateIn(b) || today
    if (s.includes('入金')) return { kind: 'bank_deposit', cardName: bank, label: s.replace(/【[^】]*】/g, '').trim(), amount, date }
    if (/出金|振込|引落|引き落/.test(s)) {
      const to = (b.match(/振込先\s*[:：]?\s*([^\n]+?)(?:\s*詳細|\n|$)/) || [])[1]
      return { kind: 'bank_withdrawal', cardName: bank, label: to ? `振込 ${to.trim()}` : '振込', amount, date }
    }
    return null
  }
  // ペイディ：「ご利用確定のお知らせ」だけを取り込む（実メールで書式を確認済み）。
  // 「ご利用の確認（未確定）」は請求確定ではない通知、「お支払いが完了しました」は残高の支払い通知なので対象外
  if (f.includes('paidy.com') && s.includes('ご利用確定のお知らせ')) {
    const match = b.match(/ご利用の確定\s+(\d{4})年(\d{1,2})月(\d{1,2})日\s+([\d,]+)円\s+(.+?)\s*(?:アプリで確認する|\n|$)/)
    return {
      kind: 'card_usage',
      cardName: 'ペイディ',
      label: match ? match[5].trim() : null,
      amount: match ? yenIn(`${match[4]}円`) : null,
      date: match ? toIsoDate(match[1], match[2], match[3]) : today,
    }
  }
  // Apple：領収書（実メールでの確認はまだ。金額は「合計」付近を使う）
  if (f.includes('apple.com') && /領収書|ご請求|receipt|invoice/i.test(s)) {
    return { kind: 'card_usage', cardName: null, label: 'Apple', amount: guessAmount(b), date: dateIn(b) || today }
  }
  return null
}
