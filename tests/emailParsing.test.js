import test from 'node:test'
import assert from 'node:assert/strict'
import { guessAmount, guessCardName, guessDate, pickText, stripHtml, toAmount } from '../supabase/functions/_shared/emailParsing.js'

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
