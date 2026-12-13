import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyEmail, guessAmount, guessCardName, guessDate, pickText, stripHtml, toAmount } from '../supabase/functions/_shared/emailParsing.js'

test('pickTextは最初に見つかったキーの値を返す', () => {
  assert.equal(pickText({ subject: 'テスト' }, ['Subject', 'subject']), 'テスト')
  assert.equal(pickText({ Subject: 'テスト2' }, ['Subject', 'subject']), 'テスト2')
  assert.equal(pickText({}, ['subject']), '')
  assert.equal(pickText({ subject: '  ' }, ['subject']), '')
})

test('stripHtmlはタグを除いて空白を整える', () => {
  assert.equal(stripHtml('<p>ご利用金額</p>&nbsp;<b>1,000円</b>'), 'ご利用金額 1,000円')
  assert.equal(stripHtml(''), '')
})

test('guessCardNameは本文に含まれるカード名を見つける', () => {
  const names = ['楽天カード', 'イオンカード']
  assert.equal(guessCardName('楽天カードご利用のお知らせ', names), '楽天カード')
  assert.equal(guessCardName('知らないカードです', names), null)
})

test('guessAmountはキーワードの近くの金額を優先する', () => {
  const text = 'いつもご利用ありがとうございます。\nご利用金額：3,980円\n参考：合計 5,000円'
  assert.equal(guessAmount(text), 3980)
})

test('guessAmountはキーワードがなければ最初の金額を使う', () => {
  assert.equal(guessAmount('コンビニで1,200円利用しました'), 1200)
  assert.equal(guessAmount('円すら書かれていない文章'), null)
})

test('guessAmountは¥表記にも対応する', () => {
  assert.equal(guessAmount('ご利用金額 ¥2,500'), 2500)
})

test('guessDateはyyyy/mm/ddとyyyy年mm月dd日の両方を読み取る', () => {
  assert.equal(guessDate('ご利用日：2026/12/5'), '2026-12-05')
  assert.equal(guessDate('2026年1月9日にご利用がありました'), '2026-01-09')
  assert.equal(guessDate('日付の情報がありません'), null)
})

test('toAmountはカンマ・円・¥記号を除いて整数にする', () => {
  assert.equal(toAmount('1,234円'), 1234)
  assert.equal(toAmount('¥500'), 500)
  assert.equal(toAmount('0'), null)
  assert.equal(toAmount(''), null)
  assert.equal(toAmount(null), null)
})

// ---- 種別判定（実際のメールの書式をもとにした架空の内容） ----
const NOW = new Date('2026-12-13T03:00:00Z')

test('三井住友カードの利用通知を読み取る（全角・カンマ付き金額）', () => {
  const body = 'ご利用カード：三井住友カードＶＩＳＡ（ＮＬ）\n\n◇利用日：2026/12/10 16:25\n◇利用先：テスト薬局　駅前店\n◇利用取引：買物\n◇利用金額：12,100円\n'
  const r = classifyEmail({ subject: 'ご利用のお知らせ【三井住友カード】', from: 'statement@vpass.ne.jp', body, now: NOW })
  assert.equal(r.kind, 'card_usage')
  assert.equal(r.amount, 12100)
  assert.equal(r.date, '2026-12-10')
  assert.equal(r.label, 'テスト薬局 駅前店')
  assert.ok(r.cardName.includes('三井住友カード'))
})

test('三井住友カードの利用通知：JPY表記の小数は円に、外貨は金額なし', () => {
  const jpy = classifyEmail({ subject: 'ご利用のお知らせ【三井住友カード】', from: 'statement@vpass.ne.jp', body: '◇利用日：2026/12/09 16:29\n◇利用先：TEST*SERVICE\n◇利用金額：720.00 JPY', now: NOW })
  assert.equal(jpy.amount, 720)
  const usd = classifyEmail({ subject: 'ご利用のお知らせ【三井住友カード】', from: 'statement@vpass.ne.jp', body: '◇利用日：2026/12/09 16:29\n◇利用先：TEST\n◇利用金額：10.00 USD', now: NOW })
  assert.equal(usd.amount, null)
})

test('三井住友カードの支払い金額のお知らせは請求額と引き落とし日を返す', () => {
  const body = '支払日　12月28日\n今月の『三井住友カードＶＩＳＡ（ＮＬ）』のお支払い金額\n38,991円\n'
  const r = classifyEmail({ subject: 'お支払い金額のお知らせ', from: 'statement@vpass.ne.jp', body, now: NOW })
  assert.equal(r.kind, 'card_billing')
  assert.equal(r.amount, 38991)
  assert.equal(r.dueDate, '2026-12-28')
})

test('支払日が年をまたぐときは翌年にする', () => {
  const r = classifyEmail({ subject: 'お支払い金額のお知らせ', from: 'statement@vpass.ne.jp', body: '支払日 1月10日\nお支払い金額\n5,000円', now: new Date('2026-12-28T03:00:00Z') })
  assert.equal(r.dueDate, '2027-01-10')
})

test('ドコモSMTBネット銀行の振込入金は金額なしの入金として読む', () => {
  const r = classifyEmail({ subject: '振込入金のお知らせ', from: 'post_master@netbk.co.jp', body: '2026年12月10日に、お客さまの代表口座円普通預金への振込入金がありました。', now: NOW })
  assert.equal(r.kind, 'bank_deposit')
  assert.equal(r.amount, null)
  assert.equal(r.date, '2026-12-10')
})

test('ドコモSMTBネット銀行のデビット・出金通知', () => {
  const debit = classifyEmail({ subject: '【デビットカード】引落しまたは入金処理のお知らせ(ドコモSMTBネット銀行)', from: 'post_master@netbk.co.jp', body: '利用日 ： 2026/11/25\n利用加盟店 ： TEST SHOP\n利用通貨 ： JPY\n利用金額 ： 1652.00', now: NOW })
  assert.equal(debit.kind, 'bank_withdrawal')
  assert.equal(debit.amount, 1652)
  assert.equal(debit.label, 'TEST SHOP')
  const out = classifyEmail({ subject: '出金のお知らせ', from: 'post_master@netbk.co.jp', body: '2026年11月28日午前1時22分にお客さまの普通預金口座より出金をいたしました。\nサービス名：ＰａｙＰａｙ', now: NOW })
  assert.equal(out.kind, 'bank_withdrawal')
  assert.equal(out.label, 'PayPay')
  assert.equal(out.date, '2026-11-28')
})

test('北國銀行の振込手続完了は出金として読む', () => {
  const r = classifyEmail({ subject: '振込手続完了【北國銀行】', from: 'hokkoku-cloud@hokkokubank.co.jp', body: '次の振込手続きが完了しました。\n・依頼日時 2026/12/10 17:18\n・指定日 2026/12/10\n・振込先 テスト タロウ\n詳細は取引状況照会でご確認ください。', now: NOW })
  assert.equal(r.kind, 'bank_withdrawal')
  assert.equal(r.date, '2026-12-10')
  assert.equal(r.label, '振込 テスト タロウ')
})

test('認証コード・注意喚起・一定金額到達などは保存しない', () => {
  assert.equal(classifyEmail({ subject: 'ネットショッピング認証コードのご案内', from: 'mail@secure.payment.vpass.ne.jp', body: '利用金額：1,000円', now: NOW }), null)
  assert.equal(classifyEmail({ subject: '【北陸銀行】【注意喚起】偽メールにご注意ください', from: 'no-reply@hokugin.co.jp', body: '', now: NOW }), null)
  assert.equal(classifyEmail({ subject: '一定金額到達のお知らせ【三井住友カード】', from: 'statement@vpass.ne.jp', body: '92904円', now: NOW }), null)
  assert.equal(classifyEmail({ subject: 'こんにちは', from: 'someone@example.com', body: '', now: NOW }), null)
})

test('ペイディ：利用確定のお知らせを取り込む（複数行・1行どちらの本文でも）', () => {
  const lines = 'ペイディのご利用が確定しました。\n\nご利用の確定\n\n2026年12月13日\n\n1,231円\n\nテスト商店 (テストショウテン)\n\nアプリで確認する\n\nお支払いまでの流れ\n\nご利用の確定（本メール）'
  const expected = { kind: 'card_usage', cardName: 'ペイディ', label: 'テスト商店 (テストショウテン)', amount: 1231, date: '2026-12-13' }
  assert.deepEqual(classifyEmail({ subject: 'ご利用確定のお知らせ', from: 'ペイディ <noreply@paidy.com>', body: lines }), expected)
  const oneLine = 'ペイディのご利用が確定しました。 ご利用の確定 2026年12月13日 1,231円 テスト商店 (テストショウテン) アプリで確認する お支払いまでの流れ'
  assert.deepEqual(classifyEmail({ subject: 'ご利用確定のお知らせ', from: 'noreply@paidy.com', body: oneLine }), expected)
})

test('ペイディ：未確定の確認・支払い完了・宣伝メールは取り込まない', () => {
  const from = 'noreply@paidy.com'
  assert.equal(classifyEmail({ subject: 'ご利用の確認（未確定）', from, body: 'ご利用の確認（未確定） 2026年12月13日 1231円' }), null)
  assert.equal(classifyEmail({ subject: 'お支払いが完了しました', from, body: 'お支払い完了 3375円' }), null)
  assert.equal(classifyEmail({ subject: '【ストア】ホリデーギフトのお買い物をペイディで', from, body: 'キャンペーン' }), null)
})
