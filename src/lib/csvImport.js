// 他の家計簿アプリ（マネーフォワードME・Zaim）や汎用CSVの取り込み用ロジック。
// 画面に依存しない純粋関数だけを置き、node --test で検証する。

const MEMO_MAX_LENGTH = 200

export const CSV_FORMAT_LABELS = {
  moneyforward: 'マネーフォワードME',
  zaim: 'Zaim',
  generic: '汎用CSV（このアプリの書き出し形式を含む）',
}

// UTF-8 として読めなければ Shift_JIS とみなす（マネーフォワードMEのCSVはShift_JIS）
export function decodeCsvBuffer(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('shift_jis').decode(buffer)
  }
}

export function parseCsv(text) {
  const raw = String(text || '')
  const source = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw // UTF-8 の BOM を除く
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (inQuotes) {
      if (char === '"' && source[index + 1] === '"') { field += '"'; index++ }
      else if (char === '"') inQuotes = false
      else field += char
    } else if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      row.push(field); field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++
      row.push(field); field = ''
      if (row.some(cell => cell.trim() !== '')) rows.push(row)
      row = []
    } else {
      field += char
    }
  }
  row.push(field)
  if (row.some(cell => cell.trim() !== '')) rows.push(row)
  return rows
}

function normalizeHeader(value) {
  return String(value || '').replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, '').trim()
}

function findColumn(header, aliases) {
  const wanted = aliases.map(normalizeHeader)
  return header.findIndex(name => wanted.includes(normalizeHeader(name)))
}

export function detectFormat(header) {
  const names = header.map(normalizeHeader)
  if (names.includes('計算対象') && names.includes('大項目')) return 'moneyforward'
  if (names.includes('方法') && names.includes('支出') && names.includes('収入')) return 'zaim'
  if (names.includes('日付') && ['金額(円)', '金額', 'Amount'].some(name => names.includes(normalizeHeader(name)))) return 'generic'
  return null
}

export function parseDate(value) {
  const match = String(value || '').trim().match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function parseAmount(value) {
  let text = String(value ?? '').trim()
  if (!text) return null
  const negativeByParens = /^\(.*\)$/.test(text)
  text = text.replace(/[−－―ー]/g, '-').replace(/[¥￥,\s円()]/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null
  const amount = Math.round(Number(text))
  return negativeByParens ? -Math.abs(amount) : amount
}

function joinMemo(...parts) {
  return parts.map(part => String(part || '').trim()).filter(Boolean).join(' / ').slice(0, MEMO_MAX_LENGTH)
}

function signedRecord(amount, base) {
  if (amount === null || amount === 0) return { skip: '金額が空または0円' }
  return { record: { ...base, type: amount > 0 ? 'income' : 'expense', amount: Math.abs(amount) } }
}

const GENERIC_TYPE_LABELS = { 収入: 'income', 支出: 'expense' }
const GENERIC_SKIPPED_TYPES = new Set(['貯金', 'クレカ', '後払い', 'クレカ支払い', '振替出', '振替入'])

function readRow(format, columns, cells) {
  const cell = index => (index >= 0 ? String(cells[index] ?? '').trim() : '')
  const date = parseDate(cell(columns.date))
  if (!date) return { skip: '日付を読み取れません' }

  if (format === 'moneyforward') {
    if (cell(columns.included) === '0') return { skip: '計算対象外' }
    if (cell(columns.transfer) === '1') return { skip: '振替' }
    return signedRecord(parseAmount(cell(columns.amount)), {
      date,
      category: cell(columns.category) || '未分類',
      memo: joinMemo(cell(columns.content), cell(columns.memo)),
    })
  }

  if (format === 'zaim') {
    const method = cell(columns.method)
    if (method === 'transfer') return { skip: '振替' }
    const expense = parseAmount(cell(columns.expense)) || 0
    const income = parseAmount(cell(columns.income)) || 0
    const isIncome = method === 'income' || (method !== 'payment' && income > 0 && expense === 0)
    const amount = isIncome ? income : expense
    if (!amount) return { skip: '金額が空または0円' }
    return {
      record: {
        date, type: isIncome ? 'income' : 'expense', amount: Math.abs(amount),
        category: cell(columns.category) || '未分類',
        memo: joinMemo(cell(columns.shop), cell(columns.item), cell(columns.memo)),
      },
    }
  }

  const base = { date, category: cell(columns.category) || '未分類', memo: joinMemo(cell(columns.memo)) }
  const typeLabel = cell(columns.type)
  if (GENERIC_SKIPPED_TYPES.has(typeLabel)) return { skip: `${typeLabel}は取り込み対象外` }
  const amount = parseAmount(cell(columns.amount))
  if (GENERIC_TYPE_LABELS[typeLabel]) {
    if (!amount) return { skip: '金額が空または0円' }
    return { record: { ...base, type: GENERIC_TYPE_LABELS[typeLabel], amount: Math.abs(amount) } }
  }
  return signedRecord(amount, base)
}

export function parseTransactionsCsv(rows) {
  if (!rows.length) return { format: null, records: [], skipped: [] }
  const header = rows[0]
  const format = detectFormat(header)
  if (!format) return { format: null, records: [], skipped: [] }

  const columns = {
    date: findColumn(header, ['日付', '年月日', 'Date']),
    amount: findColumn(header, ['金額(円)', '金額', 'Amount']),
    category: findColumn(header, format === 'moneyforward' ? ['大項目'] : ['カテゴリ', '費目', '分類']),
    memo: findColumn(header, ['メモ']),
    content: findColumn(header, ['内容']),
    type: findColumn(header, ['種別', '収支']),
    included: findColumn(header, ['計算対象']),
    transfer: findColumn(header, ['振替']),
    method: findColumn(header, ['方法']),
    expense: findColumn(header, ['支出']),
    income: findColumn(header, ['収入']),
    shop: findColumn(header, ['お店']),
    item: findColumn(header, ['品目']),
  }
  if (format === 'generic' && columns.memo < 0) columns.memo = findColumn(header, ['内容', '品目', '摘要'])

  const records = []
  const skipped = []
  rows.slice(1).forEach((cells, index) => {
    const result = readRow(format, columns, cells)
    if (result.record) records.push(result.record)
    else skipped.push({ line: index + 2, reason: result.skip })
  })
  return { format, records, skipped }
}

export function summarizeRecords(records) {
  const dates = records.map(record => record.date).sort()
  const categories = new Map()
  for (const record of records) {
    const key = `${record.type}:${record.category}`
    const entry = categories.get(key) || { type: record.type, name: record.category, count: 0 }
    entry.count += 1
    categories.set(key, entry)
  }
  return {
    from: dates[0] || null,
    to: dates[dates.length - 1] || null,
    incomeTotal: records.filter(record => record.type === 'income').reduce((sum, record) => sum + record.amount, 0),
    expenseTotal: records.filter(record => record.type === 'expense').reduce((sum, record) => sum + record.amount, 0),
    categories: [...categories.values()].sort((a, b) => b.count - a.count),
  }
}

export function recordKey(record) {
  return [record.date, record.type, record.amount, record.category, record.memo || ''].join('|')
}

// すでに登録済みの明細と同じ内容は、件数を数えながら重複として除く
// （同じ日に同じ買い物を2回した場合は、登録済み件数を差し引いた分だけ取り込む）
export function splitDuplicates(records, existingRecords) {
  const remaining = new Map()
  for (const existing of existingRecords) {
    const key = recordKey(existing)
    remaining.set(key, (remaining.get(key) || 0) + 1)
  }
  const fresh = []
  const duplicates = []
  for (const record of records) {
    const key = recordKey(record)
    if ((remaining.get(key) || 0) > 0) {
      remaining.set(key, remaining.get(key) - 1)
      duplicates.push(record)
    } else {
      fresh.push(record)
    }
  }
  return { fresh, duplicates }
}
