/**
 * 家計簿アプリ：Gmail から確認待ちへメールを送る Google Apps Script
 *
 * 対象の送信元からのメールを、アプリの受信用URL（email-webhook）へ POST します。
 * 送ったメールには Gmail のラベル「家計簿送信済み」を付け、二重に送りません。
 * 残高・明細には触れず、アプリ側で「確認待ち」になるだけです。
 *
 * 使い方は同じフォルダの README.md を見てください。
 */

// 取り込むメールの送信元（ドメインの一部）。増やしたいときはここに足します
const SENDERS = ['vpass.ne.jp', 'netbk.co.jp', 'hokkokubank.co.jp', 'hokugin.co.jp', 'apple.com', 'paidy.com']
const SENT_LABEL = '家計簿送信済み'
const LOOKBACK = 'newer_than:3d' // 取りこぼし防止に、直近3日分を毎回見る（送信済みは除く）
const MAX_BODY = 10000
const MAX_PER_RUN = 30

function forwardToKakeibo() {
  const url = PropertiesService.getScriptProperties().getProperty('WEBHOOK_URL')
  if (!url) throw new Error('スクリプトプロパティ WEBHOOK_URL に、アプリの受信用URLを設定してください')

  const label = GmailApp.getUserLabelByName(SENT_LABEL) || GmailApp.createLabel(SENT_LABEL)
  const query = `(${SENDERS.map(s => `from:${s}`).join(' OR ')}) ${LOOKBACK} -label:${SENT_LABEL}`
  const threads = GmailApp.search(query, 0, MAX_PER_RUN)

  let sent = 0
  for (const thread of threads) {
    let allOk = true
    for (const message of thread.getMessages()) {
      if (message.getDate() < new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)) continue
      const response = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({
          from: message.getFrom(),
          subject: message.getSubject(),
          message_id: message.getId(), // 同じメールを二重に取り込まないための目印
          body: message.getPlainBody().slice(0, MAX_BODY),
        }),
      })
      if (response.getResponseCode() >= 400) {
        allOk = false
        console.error(`送信に失敗しました: ${response.getResponseCode()} ${response.getContentText()}`)
        break
      }
      sent += 1
    }
    // 全部送れたスレッドだけラベルを付ける（失敗したら次回やり直す）
    if (allOk) thread.addLabel(label)
  }
  console.log(`${sent}件を送信しました`)
}
