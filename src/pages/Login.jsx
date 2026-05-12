import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  const handleAuth = async () => {
    setLoading(true)
    setMessage('')
    if (isSignUp) {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) setMessage(error.message)
      else setMessage('確認メールを送りました。メールを確認してください。')
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMessage('メールかパスワードが違います')
    }
    setLoading(false)
  }

  const handleGitHub = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: window.location.origin }
    })
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#faf8f5', padding: '16px'
    }}>
      <div style={{
        background: '#fff', border: '1px solid #e8e2da',
        borderRadius: '8px', padding: '32px 28px', width: '100%', maxWidth: '360px'
      }}>
        <h1 style={{ fontSize: '22px', fontWeight: '700', marginBottom: '4px' }}>
          家計簿
        </h1>
        <p style={{ fontSize: '12px', color: '#9a918a', marginBottom: '24px', fontFamily: 'monospace' }}>
          MY KAKEIBO · {isSignUp ? 'アカウント作成' : 'ログイン'}
        </p>

        <button onClick={handleGitHub} style={{
          width: '100%', padding: '10px', background: '#1c1816', color: '#fff',
          border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
          marginBottom: '16px', fontFamily: 'inherit'
        }}>
          GitHubでログイン
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
          <div style={{ flex: 1, height: '1px', background: '#e8e2da' }} />
          <span style={{ fontSize: '11px', color: '#9a918a' }}>または</span>
          <div style={{ flex: 1, height: '1px', background: '#e8e2da' }} />
        </div>

        <div style={{ marginBottom: '10px' }}>
          <div style={{ fontSize: '11px', color: '#9a918a', marginBottom: '4px' }}>メールアドレス</div>
          <input
            type="email" value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="example@email.com"
            style={{
              width: '100%', padding: '8px 10px', border: '1px solid #e8e2da',
              borderRadius: '4px', fontSize: '13px', fontFamily: 'inherit',
              outline: 'none', boxSizing: 'border-box'
            }}
          />
        </div>

        <div style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '11px', color: '#9a918a', marginBottom: '4px' }}>パスワード</div>
          <input
            type="password" value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="6文字以上"
            style={{
              width: '100%', padding: '8px 10px', border: '1px solid #e8e2da',
              borderRadius: '4px', fontSize: '13px', fontFamily: 'inherit',
              outline: 'none', boxSizing: 'border-box'
            }}
          />
        </div>

        {message && (
          <div style={{
            fontSize: '12px', padding: '8px 10px', borderRadius: '4px',
            marginBottom: '12px',
            background: message.includes('送り') ? '#f2f9f5' : '#fdf5f3',
            color: message.includes('送り') ? '#2d6a4f' : '#c8553d'
          }}>
            {message}
          </div>
        )}

        <button onClick={handleAuth} disabled={loading} style={{
          width: '100%', padding: '10px', background: '#2d6a4f', color: '#fff',
          border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
          fontFamily: 'inherit', opacity: loading ? 0.7 : 1
        }}>
          {loading ? '処理中...' : isSignUp ? 'アカウント作成' : 'ログイン'}
        </button>

        <button onClick={() => { setIsSignUp(!isSignUp); setMessage('') }} style={{
          width: '100%', padding: '8px', background: 'none', border: 'none',
          fontSize: '12px', color: '#9a918a', cursor: 'pointer', marginTop: '8px'
        }}>
          {isSignUp ? 'ログインはこちら' : 'アカウントを作成する'}
        </button>
      </div>
    </div>
  )
}