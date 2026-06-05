import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function InviteAccept({ session }) {
  const { token } = useParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState('loading') // loading / valid / expired / used / already / done / error

  useEffect(() => {
    if (!session) return
    handleInvite()
  }, [session])

  async function handleInvite() {
    // トークン検索
    const { data: tokenData } = await supabase
      .from('invite_tokens')
      .select('*')
      .eq('token', token)
      .single()

    if (!tokenData) { setStatus('expired'); return }
    if (tokenData.used_by) { setStatus('used'); return }
    if (new Date(tokenData.expires_at.endsWith('Z') ? tokenData.expires_at : tokenData.expires_at + 'Z') < new Date()) { setStatus('expired'); return }
    if (tokenData.created_by === session.user.id) { setStatus('error'); return }

    // すでにフレンドか確認
    const { data: existing } = await supabase
      .from('friendships')
      .select('*')
      .or(`and(requester_id.eq.${session.user.id},receiver_id.eq.${tokenData.created_by}),and(requester_id.eq.${tokenData.created_by},receiver_id.eq.${session.user.id})`)
      .single()

    if (existing) { setStatus('already'); return }

    setStatus('valid')

    // フレンド申請を作成
    await supabase.from('friendships').insert({
      requester_id: session.user.id,
      receiver_id: tokenData.created_by,
      status: 'pending',
    })

    // トークンを使用済みにする
    await supabase.from('invite_tokens').update({
      used_by: session.user.id,
      used_at: new Date().toISOString(),
    }).eq('token', token)

    setStatus('done')
    setTimeout(() => navigate('/friends'), 2000)
  }

  const S = { w: 48, h: 48, fill: 'none', strokeWidth: '1.6', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', style: { display: 'block', margin: '0 auto' } }
  const statusIcon = {
    loading: <svg {...S} stroke="#888"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
    valid:   <svg {...S} stroke="#888"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
    done:    <svg {...S} stroke="#2d6a4f"><circle cx="12" cy="12" r="10" fill="#f0fdf4"/><polyline points="20 6 9 17 4 12"/></svg>,
    expired: <svg {...S} stroke="#c8553d"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/><line x1="4.22" y1="4.22" x2="19.78" y2="19.78"/></svg>,
    used:    <svg {...S} stroke="#c8553d"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>,
    already: <svg {...S} stroke="#2d6a4f"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
    error:   <svg {...S} stroke="#c8553d"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>,
  }
  const messages = {
    loading: { title: '確認中...', text: 'しばらく待ってね', color: '#888' },
    valid:   { title: '処理中...', text: 'フレンド申請を送っています', color: '#888' },
    done:    { title: '申請を送りました！', text: '相手が承認したらフレンドになれるよ。フレンドページに移動します...', color: '#2d6a4f' },
    expired: { title: 'リンクが期限切れ', text: 'このリンクは24時間で無効になります。新しいリンクを送ってもらってね', color: '#c8553d' },
    used:    { title: 'リンクは使用済み', text: 'このリンクはすでに使われています。新しいリンクを送ってもらってね', color: '#c8553d' },
    already: { title: 'すでにフレンドです', text: 'もうフレンドだよ！', color: '#2d6a4f' },
    error:   { title: 'エラー', text: '自分のリンクは使えないよ', color: '#c8553d' },
  }

  const msg = messages[status] || messages.error

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: '#faf8f5', padding: '20px',
    }}>
      <div style={{
        background: '#fff', borderRadius: '12px', padding: '40px 24px',
        textAlign: 'center', maxWidth: '320px', width: '100%',
        border: '1px solid #e8e2da',
      }}>
        <div style={{ marginBottom: '16px' }}>{statusIcon[status] || statusIcon.error}</div>
        <div style={{ fontSize: '18px', fontWeight: '700', color: msg.color, marginBottom: '10px' }}>{msg.title}</div>
        <div style={{ fontSize: '13px', color: '#9a918a', lineHeight: '1.6', marginBottom: '20px' }}>{msg.text}</div>
        {['expired', 'used', 'error', 'already'].includes(status) && (
          <button onClick={() => navigate('/')} style={{
            padding: '10px 24px', background: '#1c1816', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer',
          }}>ホームに戻る</button>
        )}
      </div>
    </div>
  )
}
