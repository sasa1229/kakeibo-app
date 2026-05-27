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
    if (new Date(tokenData.expires_at) < new Date()) { setStatus('expired'); return }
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

  const messages = {
    loading: { emoji: '⏳', title: '確認中...', text: 'しばらく待ってね', color: '#888' },
    valid: { emoji: '🔍', title: '処理中...', text: 'フレンド申請を送っています', color: '#888' },
    done: { emoji: '🎉', title: '申請を送りました！', text: '相手が承認したらフレンドになれるよ。フレンドページに移動します...', color: '#2d6a4f' },
    expired: { emoji: '⏰', title: 'リンクが期限切れ', text: 'このリンクは24時間で無効になります。新しいリンクを送ってもらってね', color: '#c8553d' },
    used: { emoji: '🚫', title: 'リンクは使用済み', text: 'このリンクはすでに使われています。新しいリンクを送ってもらってね', color: '#c8553d' },
    already: { emoji: '👥', title: 'すでにフレンドです', text: 'もうフレンドだよ！', color: '#2d6a4f' },
    error: { emoji: '❌', title: 'エラー', text: '自分のリンクは使えないよ', color: '#c8553d' },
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
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>{msg.emoji}</div>
        <div style={{ fontSize: '18px', fontWeight: '700', color: msg.color, marginBottom: '10px' }}>{msg.title}</div>
        <div style={{ fontSize: '13px', color: '#9a918a', lineHeight: '1.6', marginBottom: '20px' }}>{msg.text}</div>
        {['expired', 'used', 'error', 'already'].includes(status) && (
          <button onClick={() => navigate('/home')} style={{
            padding: '10px 24px', background: '#1c1816', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer',
          }}>ホームに戻る</button>
        )}
      </div>
    </div>
  )
}
