/**
 * 家計簿アプリ：Gmail から確認待ちへメールを送る Google Apps Script
 *
 * 対象の送信元からのメールを、アプリの受信用URL（email-webhook）へ POST します。
 * 残高・明細には触れず、アプリ側で「確認待ち」になるだけです。
 *
 * 二重取り込みの防止：
 *   ・アプリ側が、メール固有のID（message_id）で同じメールの2回目以降を無視します。
 *   ・このスクリプトも、最後に送れたメールの時刻を覚え、それより新しいメールだけを送ります。
 *     （Gmailは同じ件名のメールを1つのスレッドにまとめるため、スレッド単位のラベルでは、
 *      同じスレッドに後から届いたメールを取りこぼしてしまいます。メール単位で時刻を見ます）
 *   ・送れたスレッドには、見てわかるようにラベル「家計簿送信済み」を付けます（動作には影響しません）。
 *
 * 使い方は同じフォルダの README.md を見てください。
 */

// 取り込むメールの送信元（ドメインの一部）。増やしたいときはここに足します
const SENDERS = ['vpass.ne.jp', 'netbk.co.jp', 'hokkokubank.co.jp', 'hokugin.co.jp', 'apple.com', 'paidy.com']
const SENT_LABEL = '家計簿送信済み'
const LOOKBACK = 'newer_than:3d' // 取りこぼし防止に、直近3日分を毎回見る
const OVERLAP_MS = 10 * 60 * 1000 // 時刻の記録から少し戻って見る（重なった分はアプリ側が無視する）
const MAX_BODY = 10000
const MAX_THREADS = 50
const LAST_SENT_KEY = 'LAST_SENT_MS'

function forwardToKakeibo() {
  const props = PropertiesService.getScriptProperties()
  const url = props.getProperty('WEBHOOK_URL')
  if (!url) throw new Error('スクリプトプロパティ WEBHOOK_URL に、アプリの受信用URLを設定してください')

  const lastSent = Number(props.getProperty(LAST_SENT_KEY)) || Date.now() - 3 * 24 * 60 * 60 * 1000
  const since = lastSent - OVERLAP_MS

  const query = `(${SENDERS.map(s => `from:${s}`).join(' OR ')}) ${LOOKBACK}`
  const threads = GmailApp.search(query, 0, MAX_THREADS)

  // 新しいメールを、古い順に並べる
  const targets = []
  for (const thread of threads) {
    for (const message of thread.getMessages()) {
      if (message.getDate().getTime() > since) targets.push({ thread, message })
    }
  }
  targets.sort((a, b) => a.message.getDate().getTime() - b.message.getDate().getTime())

  const label = GmailApp.getUserLabelByName(SENT_LABEL) || GmailApp.createLabel(SENT_LABEL)
  let sent = 0
  let newest = lastSent
  let firstFailure = null
  for (const { thread, message } of targets) {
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
      console.error(`送信に失敗しました: ${response.getResponseCode()} ${response.getContentText()}`)
      // 失敗した1通のせいで、あとのメールが止まらないよう続ける。ただし記録する時刻は失敗の手前までしか進めず、
      // 次回はそこからやり直す（送れた分が重なっても、アプリ側が無視する。3日たつと探す範囲から外れる）
      if (firstFailure === null) firstFailure = message.getDate().getTime()
      continue
    }
    thread.addLabel(label)
    newest = Math.max(newest, message.getDate().getTime())
    sent += 1
  }
  if (firstFailure !== null) newest = Math.min(newest, firstFailure - 1)
  props.setProperty(LAST_SENT_KEY, String(newest))
  console.log(`${sent}件を送信しました`)
}
