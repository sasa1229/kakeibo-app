import { useState } from 'react'
import { supabase } from '../lib/supabaseOffline'
import { getUserErrorMessage } from '../lib/userError'

function webhookUrl(token) {
  const base = import.meta.env.VITE_SUPABASE_URL || ''
  return `${base}/functions/v1/email-webhook?token=${token}`
}

export default function EmailImportSettings({ userId, token, onTokenChange, colors, sectionStyle, sectionHeaderStyle }) {
  const { accent, accentLight, border, ink, muted } = colors
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [copied, setCopied] = useState(false)

  async function issue() {
    setBusy(true)
    setMessage(null)
    try {
      const next = crypto.randomUUID().replace(/-/g, '')
      const { error } = await supabase.from('profiles').update({ email_import_token: next }).eq('id', userId)
      if (error) throw error
      onTokenChange(next)
      setMessage({ type: 'ok', text: '受信用URLを発行しました' })
    } catch (error) {
      setMessage({ type: 'error', text: getUserErrorMessage(error, '発行できませんでした') })
    } finally {
      setBusy(false)
    }
  }

  async function revoke() {
    setBusy(true)
    setMessage(null)
    try {
      const { error } = await supabase.from('profiles').update({ email_import_token: null }).eq('id', userId)
      if (error) throw error
      onTokenChange(null)
      setMessage({ type: 'ok', text: '無効にしました' })
    } catch (error) {
      setMessage({ type: 'error', text: getUserErrorMessage(error, '失敗しました') })
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(webhookUrl(token))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* クリップボードが使えない環境では何もしない */ }
  }

  return (
    <div className="card-in" style={sectionStyle}>
      <div style={sectionHeaderStyle}>
        <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }}>
          <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 6-10 7L2 6" />
        </svg>
        メールからの自動取り込み
      </div>
      <div style={{ padding: '16px' }}>
        <div style={{ fontSize: '13px', color: muted, lineHeight: 1.7, marginBottom: '12px' }}>
          カード会社からのメールを、Gmailの無料の仕組み（Google Apps Script）または外部の受信サービス（Parseurなど）経由で受け取り、「確認待ち」として一覧に貯めます。残高や明細には自動で反映されず、確認して「記録する」を押した分だけ反映されます。
        </div>
        {token ? (
          <>
            <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>このURLをApps Scriptのスクリプトプロパティ WEBHOOK_URL（設定手順は docs/gmail-apps-script/README.md）、またはParseurなどのWebhook設定欄に貼り付けてください</div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input readOnly value={webhookUrl(token)} onFocus={e => e.target.select()} style={{ flex: 1, minWidth: 0, height: '38px', padding: '0 10px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px', color: ink, background: 'none' }} />
              <button onClick={copy} style={{ flexShrink: 0, height: '38px', padding: '0 12px', border: `1px solid ${accent}`, borderRadius: '8px', background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>{copied ? 'コピー済' : 'コピー'}</button>
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
              <button onClick={issue} disabled={busy} style={{ flex: 1, padding: '10px', border: `1px solid ${border}`, borderRadius: '12px', background: 'none', color: ink, fontSize: '15px', cursor: busy ? 'default' : 'pointer' }}>URLを再発行</button>
              <button onClick={revoke} disabled={busy} style={{ flex: 1, padding: '10px', border: `1px solid ${border}`, borderRadius: '12px', background: 'none', color: '#b42318', fontSize: '15px', cursor: busy ? 'default' : 'pointer' }}>無効にする</button>
            </div>
          </>
        ) : (
          <button onClick={issue} disabled={busy} style={{ width: '100%', padding: '12px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: busy ? 'default' : 'pointer' }}>受信用URLを発行する</button>
        )}
        {message && (
          <div style={{ fontSize: '15px', lineHeight: 1.6, padding: '8px 10px', borderRadius: '8px', marginTop: '12px', background: message.type === 'ok' ? accentLight : '#fdf5f3', color: message.type === 'ok' ? accent : '#b42318' }}>
            {message.text}
          </div>
        )}
      </div>
    </div>
  )
}
