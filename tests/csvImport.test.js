import test from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeCsvBuffer,
  parseAmount,
  parseCsv,
  parseDate,
  parseTransactionsCsv,
  splitDuplicates,
  summarizeRecords,
} from '../src/lib/csvImport.js'

const MONEYFORWARD = [
  '"計算対象","日付","内容","金額（円）","保有金融機関","大項目","中項目","メモ","振替","ID"',
  '"1","2026/09/03","セブンイレブン","-540","楽天カード","食費","コンビニ","朝食","0","a1"',
  '"1","2026/09/25","給与","280000","三菱UFJ","収入","給与","","0","a2"',
  '"0","2026/09/05","対象外","-1000","現金","その他","","","0","a3"',
  '"1","2026/09/06","楽天カード引落","-42000","三菱UFJ","現金・カード","カード引き落とし","","1","a4"',
  '"1","2026/13/40","日付エラー","-100","現金","食費","","","0","a5"',
].join('\r\n')

const ZAIM = [
  '日付,方法,カテゴリ,カテゴリの内訳,支払元,入金先,品目,メモ,お店,通貨,収入,支出,振替,残高調整,通貨変換前の金額,集計の設定',
  '2026-09-01,payment,食費,食料品,財布,-,,まとめ買い,イオン,JPY,0,3250,0,0,3250,常に集計に含める',
  '2026-09-25,income,給与,-,-,銀行,,,,JPY,300000,0,0,0,300000,常に集計に含める',
  '2026-09-26,transfer,-,-,銀行,財布,,,,JPY,0,0,10000,0,10000,常に集計に含める',
].join('\n')

const OWN = [
  '"日付","種別","カテゴリ","メモ","金額（円）","資産"',
  '"2026-09-01","支出","食費","昼食, ラーメン","-980","財布"',
  '"2026-09-02","収入","副収入","フリマ","1500",""',
  '"2026-09-03","クレカ","食費","カード払い","-500",""',
  '"2026-09-04","貯金","貯金","","-3000",""',
].join('\n')

test('CSVの引用符・カンマ・改行を正しく分割する', () => {
  const rows = parseCsv('a,"b,c","d""e"\r\n"x\ny",2,3\n')
  assert.deepEqual(rows, [['a', 'b,c', 'd"e'], ['x\ny', '2', '3']])
})

test('マネーフォワードMEの形式を判定し、振替・計算対象外・不正な日付を除く', () => {
  const result = parseTransactionsCsv(parseCsv(MONEYFORWARD))
  assert.equal(result.format, 'moneyforward')
  assert.equal(result.records.length, 2)
  assert.deepEqual(result.records[0], { date: '2026-09-03', category: '食費', memo: 'セブンイレブン / 朝食', type: 'expense', amount: 540 })
  assert.equal(result.records[1].type, 'income')
  assert.deepEqual(result.skipped.map(item => item.reason), ['計算対象外', '振替', '日付を読み取れません'])
})

test('Zaimの形式を判定し、振替を除く', () => {
  const result = parseTransactionsCsv(parseCsv(ZAIM))
  assert.equal(result.format, 'zaim')
  assert.equal(result.records.length, 2)
  assert.deepEqual(result.records[0], { date: '2026-09-01', type: 'expense', amount: 3250, category: '食費', memo: 'イオン / まとめ買い' })
  assert.equal(result.records[1].amount, 300000)
  assert.equal(result.skipped[0].reason, '振替')
})

test('このアプリの書き出しCSVは収入・支出だけ取り込む', () => {
  const result = parseTransactionsCsv(parseCsv(OWN))
  assert.equal(result.format, 'generic')
  assert.equal(result.records.length, 2)
  assert.equal(result.records[0].memo, '昼食, ラーメン')
  assert.equal(result.records[1].type, 'income')
  assert.deepEqual(result.skipped.map(item => item.reason), ['クレカは取り込み対象外', '貯金は取り込み対象外'])
})

test('対応しないCSVは形式を判定しない', () => {
  assert.equal(parseTransactionsCsv(parseCsv('名前,年齢\nA,3')).format, null)
  assert.equal(parseTransactionsCsv([]).format, null)
})

test('日付と金額の表記ゆれを吸収する', () => {
  assert.equal(parseDate('2026/9/3'), '2026-09-03')
  assert.equal(parseDate('2026年9月3日'), '2026-09-03')
  assert.equal(parseDate('2026-02-30'), null)
  assert.equal(parseAmount('¥1,234'), 1234)
  assert.equal(parseAmount('−500'), -500)
  assert.equal(parseAmount('(800)'), -800)
  assert.equal(parseAmount('abc'), null)
})

test('Shift_JISのCSVを文字化けなく読める', () => {
  assert.equal(decodeCsvBuffer(new Uint8Array([0x90, 0x48, 0x94, 0xef])), '食費')
  assert.equal(decodeCsvBuffer(new TextEncoder().encode('食費')), '食費')
})

test('取り込み内容の集計とカテゴリ一覧', () => {
  const summary = summarizeRecords(parseTransactionsCsv(parseCsv(ZAIM)).records)
  assert.equal(summary.from, '2026-09-01')
  assert.equal(summary.to, '2026-09-25')
  assert.equal(summary.expenseTotal, 3250)
  assert.equal(summary.incomeTotal, 300000)
  assert.equal(summary.categories.length, 2)
})

test('登録済みと同じ明細は件数を数えて重複として除く', () => {
  const record = { date: '2026-09-01', type: 'expense', amount: 500, category: '食費', memo: 'コンビニ' }
  const { fresh, duplicates } = splitDuplicates(
    [record, record, record, { ...record, amount: 600 }],
    [{ ...record }, { ...record }],
  )
  assert.equal(duplicates.length, 2)
  assert.equal(fresh.length, 2)
  assert.equal(splitDuplicates([{ ...record, memo: '' }], [{ ...record, memo: null }]).duplicates.length, 1)
})

test('UTF-8のBOMつきCSVでも先頭の列名を読める', () => {
  const rows = parseCsv(String.fromCharCode(0xfeff) + '日付,金額\n2026-09-01,-100')
  assert.equal(rows[0][0], '日付')
})
