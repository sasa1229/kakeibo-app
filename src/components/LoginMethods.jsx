import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getUserErrorMessage } from '../lib/userError'

// ログイン方法：メール・GitHub・Google。Google をつなぐと、次から Google でも同じアカウントにログインできる
const PROVIDERS = [
  { key: 'email', label: 'メールとパスワード' },
  { key: 'github', label: 'GitHub' },
  { key: 'google', label: 'Google' },
]

export default function LoginMethods({ colors, rowStyle }) {
  const { accent, border, ink, muted, danger } = colors
  const [identities, setIdentities] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  async function load() {
    const { data, error } = await supabase.auth.getUserIdentities()
    if (error) setMessage({ type: 'error', text: getUserErrorMessage(error, 'ログイン方法を読み込めませんでした') })
    else setIdentities(data?.identities || [])
  }
  useEffect(() => { load() }, [])

  async function linkGoogle() {
    setBusy(true)
    setMessage(null)
    const { error } = await supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: `${window.location.origin}/profile`, queryParams: { prompt: 'select_account' } } })
    // 成功すると Google の画面へ移動する。戻ってこなかった（失敗した）ときだけここに来る
    if (error) {
      setMessage({ type: 'error', text: error.message?.includes('Manual linking is disabled') ? 'Googleとの連携がまだ有効になっていません（管理者の設定が必要です）' : getUserErrorMessage(error, 'Googleと連携できませんでした') })
      setBusy(false)
    }
  }

  async function unlink(identity) {
    if (!window.confirm('Googleとの連携を解除しますか？（Googleでログインできなくなります）')) return
    setBusy(true)
    setMessage(null)
    const { error } = await supabase.auth.unlinkIdentity(identity)
    if (error) setMessage({ type: 'error', text: getUserErrorMessage(error, '連携を解除できませんでした') })
    else { setMessage({ type: 'ok', text: 'Googleとの連携を解除しました' }); await load() }
    setBusy(false)
  }

  if (!identities) return null
  const byProvider = provider => identities.find(identity => identity.provider === provider)
  return (
    <div>
      {PROVIDERS.filter(provider => provider.key === 'google' || byProvider(provider.key)).map(provider => {
        const identity = byProvider(provider.key)
        return (
          <div key={provider.key} style={rowStyle}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '15px', color: ink }}>{provider.label}</div>
              {identity?.identity_data?.email && <div style={{ fontSize: '13px', color: muted, marginTop: '2px', lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{identity.identity_data.email}</div>}
            </div>
            {provider.key === 'google' ? (
              identity ? (
                identities.length > 1
                  ? <button className="compact" onClick={() => unlink(identity)} disabled={busy} style={{ flexShrink: 0, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '5px 12px', fontSize: '15px', color: danger, cursor: 'pointer' }}>解除</button>
                  : <span style={{ fontSize: '13px', color: muted }}>連携済み</span>
              ) : (
                <button className="compact" onClick={linkGoogle} disabled={busy} style={{ flexShrink: 0, background: accent, border: 'none', borderRadius: '8px', padding: '6px 12px', fontSize: '15px', fontWeight: '700', color: '#fff', cursor: 'pointer' }}>連携する</button>
              )
            ) : (
              <span style={{ fontSize: '13px', color: muted, flexShrink: 0 }}>使用中</span>
            )}
          </div>
        )
      })}
      {message && (
        <div style={{ fontSize: '15px', lineHeight: 1.6, padding: '8px 16px', color: message.type === 'ok' ? accent : danger }}>{message.text}</div>
      )}
    </div>
  )
}
