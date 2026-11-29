import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { signInAsDemo } from '../lib/demo'

// パスワード欄：右の目のアイコンで、入力した文字の表示と非表示を切り替える
function PasswordInput({ style, ...props }) {
  const [visible, setVisible] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <input {...props} type={visible ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        style={{ ...style, paddingRight: '46px' }} />
      <button type="button" className="compact" onClick={() => setVisible(v => !v)} aria-label={visible ? 'パスワードを隠す' : 'パスワードを表示'}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: '44px', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', color: '#6b635c' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <line x1="3" y1="3" x2="21" y2="21" />}
        </svg>
      </button>
    </div>
  )
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [isForgot, setIsForgot] = useState(false)
  const [isResetMode, setIsResetMode] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('error')

useEffect(() => {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')

  if (code) {
    supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (!error) {
        window.history.replaceState({}, document.title, window.location.pathname)
      }
    })
  }

  const hash = window.location.hash
  if (hash.includes('type=recovery')) {
    setIsResetMode(true)
  }

  const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      setIsResetMode(true)
    }
  })

  return () => subscription.unsubscribe()
}, [])
  const handleAuth = async () => {
    if (isSignUp && password.length < 8) {
      setMessage('パスワードは8文字以上にしてください')
      setMessageType('error')
      return
    }
    setLoading(true)
    setMessage('')
    if (isSignUp) {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) { setMessage(error.message); setMessageType('error') }
      else { setMessage('確認メールを送りました。メールを確認してください。'); setMessageType('success') }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) { setMessage('メールかパスワードが違います'); setMessageType('error') }
    }
    setLoading(false)
  }

  const handleDemo = async () => {
    setLoading(true)
    const { error } = await signInAsDemo(supabase)
    if (error) { setMessage('デモにログインできませんでした。時間をおいて試してください'); setMessageType('error') }
    setLoading(false)
  }

  const handleGoogle = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } }
    })
  }

  const handleGitHub = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: window.location.origin }
    })
  }

  const handleForgotPassword = async () => {
    if (!email) { setMessage('メールアドレスを入力してください'); setMessageType('error'); return }
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (error) { setMessage('エラーが発生しました'); setMessageType('error') }
    else { setMessage('パスワードリセットメールを送りました！メールを確認してください。'); setMessageType('success') }
    setLoading(false)
  }

  const handleResetPassword = async () => {
    if (!newPassword) { setMessage('新しいパスワードを入力してください'); setMessageType('error'); return }
    if (newPassword !== confirmPassword) { setMessage('パスワードが一致しません'); setMessageType('error'); return }
    if (newPassword.length < 8) { setMessage('パスワードは8文字以上にしてください'); setMessageType('error'); return }
    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) { setMessage('エラーが発生しました: ' + error.message); setMessageType('error') }
    else {
      setMessage('パスワードを変更しました！ログインしてください。')
      setMessageType('success')
      setIsResetMode(false)
      setTimeout(() => setMessage(''), 3000)
    }
    setLoading(false)
  }

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: '1px solid #e8e2da',
    borderRadius: '4px', fontSize: '15px', fontFamily: 'inherit',
    outline: 'none', boxSizing: 'border-box', background: '#faf8f5',
  }

  const btnStyle = (bg, color) => ({
    width: '100%', padding: '12px', background: bg, color: color,
    border: 'none', borderRadius: '4px', fontSize: '15px',
    cursor: 'pointer', fontFamily: 'inherit',
  })

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#faf8f5', padding: '16px'
    }}>
      <div style={{
        background: '#fff', border: '1px solid #e8e2da',
        borderRadius: '8px', padding: '32px 28px',
        width: '100%', maxWidth: '360px'
      }}>
        <h1 style={{ fontSize: '18px', fontWeight: '700', marginBottom: '4px' }}>家計簿</h1>

        {/* パスワードリセットモード */}
        {isResetMode ? (
          <>
            <p style={{ fontSize: '13px', color: '#6b635c', marginBottom: '24px' }}>
              MY KAKEIBO · 新しいパスワードを設定
            </p>
            <div style={{ marginBottom: '10px' }}>
              <div style={{ fontSize: '13px', color: '#6b635c', marginBottom: '4px' }}>新しいパスワード（8文字以上）</div>
              <PasswordInput value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="新しいパスワード" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', color: '#6b635c', marginBottom: '4px' }}>パスワード確認</div>
              <PasswordInput value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="もう一度入力" style={inputStyle} />
            </div>
            {message && (
              <div style={{
                fontSize: '13px', padding: '8px 10px', borderRadius: '4px', marginBottom: '12px',
                background: messageType === 'success' ? '#f2f9f5' : '#fdf5f3',
                color: messageType === 'success' ? '#2d6a4f' : '#b42318',
              }}>{message}</div>
            )}
            <button onClick={handleResetPassword} disabled={loading} style={btnStyle('#2d6a4f', '#fff')}>
              {loading ? '変更中...' : 'パスワードを変更する'}
            </button>
          </>
        ) : isForgot ? (
          /* パスワード忘れモード */
          <>
            <p style={{ fontSize: '13px', color: '#6b635c', marginBottom: '24px' }}>
              MY KAKEIBO · パスワードリセット
            </p>
            <p style={{ fontSize: '13px', color: '#4a4540', marginBottom: '16px', lineHeight: '1.7' }}>
              登録したメールアドレスを入力してください。パスワードリセット用のリンクをお送りします。
            </p>
            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', color: '#6b635c', marginBottom: '4px' }}>メールアドレス</div>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" style={inputStyle} />
            </div>
            {message && (
              <div style={{
                fontSize: '13px', padding: '8px 10px', borderRadius: '4px', marginBottom: '12px',
                background: messageType === 'success' ? '#f2f9f5' : '#fdf5f3',
                color: messageType === 'success' ? '#2d6a4f' : '#b42318',
              }}>{message}</div>
            )}
            <button onClick={handleForgotPassword} disabled={loading} style={btnStyle('#1c1816', '#faf8f5')}>
              {loading ? '送信中...' : 'リセットメールを送る'}
            </button>
            <button onClick={() => { setIsForgot(false); setMessage('') }} style={{
              width: '100%', padding: '8px', background: 'none', border: 'none',
              fontSize: '13px', color: '#6b635c', cursor: 'pointer', marginTop: '8px',
            }}>← ログインに戻る</button>
          </>
        ) : (
          /* 通常ログイン・登録モード */
          <>
            <p style={{ fontSize: '13px', color: '#6b635c', marginBottom: '24px' }}>
              MY KAKEIBO · {isSignUp ? 'アカウント作成' : 'ログイン'}
            </p>

            {!isSignUp && (
              <button onClick={handleDemo} disabled={loading} style={{
                ...btnStyle('#2d6a4f', '#fff'), fontWeight: '700', marginBottom: '6px'
              }}>
                デモで試す（ログイン不要）
              </button>
            )}
            {!isSignUp && (
              <p style={{ fontSize: '13px', color: '#6b635c', margin: '0 0 14px', textAlign: 'center' }}>見本データで試せます（毎朝リセット）</p>
            )}

            <button onClick={handleGoogle} style={{
              ...btnStyle('#1c1816', '#fff'), marginBottom: '10px'
            }}>
              Googleでログイン
            </button>

            <button onClick={handleGitHub} style={{
              ...btnStyle('#1c1816', '#fff'), marginBottom: '16px'
            }}>
              GitHubでログイン
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <div style={{ flex: 1, height: '1px', background: '#e8e2da' }} />
              <span style={{ fontSize: '13px', color: '#6b635c' }}>または</span>
              <div style={{ flex: 1, height: '1px', background: '#e8e2da' }} />
            </div>

            <div style={{ marginBottom: '10px' }}>
              <div style={{ fontSize: '13px', color: '#6b635c', marginBottom: '4px' }}>メールアドレス</div>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" style={inputStyle} />
            </div>

            <div style={{ marginBottom: '8px' }}>
              <div style={{ fontSize: '13px', color: '#6b635c', marginBottom: '4px' }}>パスワード</div>
              <PasswordInput value={password} onChange={e => setPassword(e.target.value)}
                placeholder="8文字以上"
                onKeyDown={e => e.key === 'Enter' && handleAuth()}
                style={inputStyle} />
            </div>

            {/* パスワードを忘れた方 */}
            {!isSignUp && (
              <div style={{ textAlign: 'right', marginBottom: '12px' }}>
                <button onClick={() => { setIsForgot(true); setMessage('') }} style={{
                  background: 'none', border: 'none', fontSize: '13px',
                  color: '#6b635c', cursor: 'pointer', textDecoration: 'underline',
                }}>
                  パスワードを忘れた方はこちら
                </button>
              </div>
            )}

            {message && (
              <div style={{
                fontSize: '13px', padding: '8px 10px', borderRadius: '4px', marginBottom: '12px',
                background: messageType === 'success' ? '#f2f9f5' : '#fdf5f3',
                color: messageType === 'success' ? '#2d6a4f' : '#b42318',
              }}>{message}</div>
            )}

            <button onClick={handleAuth} disabled={loading} style={btnStyle('#2d6a4f', '#fff')}>
              {loading ? '処理中...' : isSignUp ? 'アカウント作成' : 'ログイン'}
            </button>

            <button onClick={() => { setIsSignUp(!isSignUp); setMessage('') }} style={{
              width: '100%', padding: '8px', background: 'none', border: 'none',
              fontSize: '13px', color: '#6b635c', cursor: 'pointer', marginTop: '8px',
            }}>
              {isSignUp ? 'ログインはこちら' : 'アカウントを作成する'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}