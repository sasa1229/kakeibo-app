import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

const AVATAR_EMOJIS = [
  '🐱','🐶','🐰','🐻','🐼','🐨','🦊','🐯',
  '🐸','🐧','🦁','🐮','🐷','🐹','🦝','🐺',
  '🌸','🌺','🌻','🌹','🍀','🌈','⭐','🌙',
  '🍎','🍓','🍒','🍑','🥝','🍋','🍇','🍉',
  '💎','👑','🎀','🎸','🎨','📚','✈️','🗼',
]

export default function Profile({ session }) {
  const [stats, setStats] = useState({ totalTx: 0, totalSaving: 0, totalIncome: 0, totalExpense: 0 })
  const [loading, setLoading] = useState(true)
  const [avatar, setAvatar] = useState('🐱')
  const [displayName, setDisplayName] = useState('')
  const [showAvatarPicker, setShowAvatarPicker] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwMessage, setPwMessage] = useState('')
  const [pwMessageType, setPwMessageType] = useState('error')
  const [pwLoading, setPwLoading] = useState(false)
  const [showPwForm, setShowPwForm] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [nameEditing, setNameEditing] = useState(false)
  const [nameSaving, setNameSaving] = useState(false)

  const user = session.user
  const createdAt = user.created_at ? new Date(user.created_at) : null
  const daysSince = createdAt ? Math.floor((new Date() - createdAt) / (1000 * 60 * 60 * 24)) : 0
  const isGitHub = user.app_metadata?.provider === 'github'

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const [{ data: txData }, { data: profileData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', user.id),
      supabase.from('profiles').select('*').eq('id', user.id).single(),
    ])
    if (txData) {
      const totalIncome = txData.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      const totalExpense = txData.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
      const totalSaving = txData.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
      setStats({ totalTx: txData.length, totalIncome, totalExpense, totalSaving })
    }
    if (profileData) {
      if (profileData.avatar_emoji) setAvatar(profileData.avatar_emoji)
      if (profileData.display_name) setDisplayName(profileData.display_name)
    }
    setLoading(false)
  }

  async function handleAvatarSelect(emoji) {
    setAvatar(emoji)
    setShowAvatarPicker(false)
    await supabase.from('profiles').update({ avatar_emoji: emoji }).eq('id', user.id)
  }

  async function handleNameSave() {
    setNameSaving(true)
    await supabase.from('profiles').update({ display_name: displayName }).eq('id', user.id)
    setNameEditing(false)
    setNameSaving(false)
  }

  async function handlePasswordChange() {
    if (!newPassword) { setPwMessage('新しいパスワードを入力してください'); setPwMessageType('error'); return }
    if (newPassword.length < 6) { setPwMessage('6文字以上で入力してください'); setPwMessageType('error'); return }
    if (newPassword !== confirmPassword) { setPwMessage('パスワードが一致しません'); setPwMessageType('error'); return }
    setPwLoading(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) {
      setPwMessage('変更に失敗しました: ' + error.message)
      setPwMessageType('error')
    } else {
      setPwMessage('パスワードを変更しました！')
      setPwMessageType('success')
      setNewPassword('')
      setConfirmPassword('')
      setTimeout(() => { setPwMessage(''); setShowPwForm(false) }, 2000)
    }
    setPwLoading(false)
  }

  async function handleExportCSV() {
    setExportLoading(true)
    const { data } = await supabase
      .from('transactions').select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: false })
    if (data) {
      const header = '日付,種類,カテゴリ,メモ,金額,クレカ,請求月,定期\n'
      const rows = data.map(t => [
        t.date, t.type, t.category, t.memo || '', t.amount,
        t.credit_card || '', t.billing_month || '', t.is_recurring ? '定期' : '',
      ].join(',')).join('\n')
      const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `kakeibo_${format(new Date(), 'yyyyMM')}.csv`
      a.click()
      URL.revokeObjectURL(url)
    }
    setExportLoading(false)
  }

  async function handleLogout() {
    await supabase.auth.signOut()
  }

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: '1px solid #e8e2da',
    borderRadius: '4px', fontSize: '14px', background: '#faf8f5', outline: 'none',
  }
  const sectionStyle = {
    background: '#fff', border: '1px solid #e8e2da',
    borderRadius: '8px', overflow: 'hidden', marginBottom: '12px',
  }
  const rowStyle = {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '13px 16px', borderBottom: '1px solid #f5f2ee',
  }

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto' }}>

      {/* 絵文字ピッカー */}
      {showAvatarPicker && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-end' }}>
          <div style={{ background: '#faf8f5', borderRadius: '12px 12px 0 0', width: '100%', maxWidth: '480px', margin: '0 auto', padding: '20px 16px 32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700' }}>アイコンを選ぶ</div>
              <button onClick={() => setShowAvatarPicker(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#9a918a' }}>×</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '8px' }}>
              {AVATAR_EMOJIS.map(emoji => (
                <button key={emoji} onClick={() => handleAvatarSelect(emoji)} style={{
                  background: avatar === emoji ? '#1c1816' : '#fff',
                  border: '1px solid #e8e2da', borderRadius: '8px',
                  fontSize: '22px', padding: '8px 4px', cursor: 'pointer',
                  transition: 'all 0.15s',
                }}>
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 24px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '16px' }}>PROFILE</div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {/* アバター */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div onClick={() => setShowAvatarPicker(true)} style={{
              width: '64px', height: '64px', borderRadius: '50%',
              background: '#2a2725', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: '32px', cursor: 'pointer',
              border: '2px solid #444', transition: 'border-color 0.15s',
            }}>
              {avatar}
            </div>
            <div onClick={() => setShowAvatarPicker(true)} style={{
              position: 'absolute', bottom: 0, right: 0,
              width: '20px', height: '20px', borderRadius: '50%',
              background: '#2d6a4f', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: '10px', cursor: 'pointer',
              border: '2px solid #1c1816',
            }}>✏️</div>
          </div>

          <div style={{ flex: 1 }}>
            {/* 表示名 */}
            {nameEditing ? (
              <div style={{ display: 'flex', gap: '6px', marginBottom: '4px' }}>
                <input
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder="名前を入力..."
                  style={{ flex: 1, padding: '4px 8px', background: '#2a2725', border: '1px solid #444', borderRadius: '4px', color: '#faf8f5', fontSize: '14px', outline: 'none' }}
                  autoFocus
                />
                <button onClick={handleNameSave} disabled={nameSaving} style={{ padding: '4px 10px', background: '#2d6a4f', border: 'none', borderRadius: '4px', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                  {nameSaving ? '...' : '保存'}
                </button>
                <button onClick={() => setNameEditing(false)} style={{ padding: '4px 8px', background: 'none', border: 'none', color: '#888', fontSize: '12px', cursor: 'pointer' }}>×</button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <div style={{ fontSize: '16px', fontWeight: '700' }}>
                  {displayName || user.user_metadata?.user_name || user.user_metadata?.name || 'ユーザー'}
                </div>
                <button onClick={() => setNameEditing(true)} style={{ background: 'none', border: 'none', color: '#888', fontSize: '11px', cursor: 'pointer' }}>✏️</button>
              </div>
            )}
            <div style={{ fontSize: '12px', color: '#888', ...MONO }}>{user.email}</div>
            <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>
              {isGitHub ? 'GitHubでログイン中' : 'メールでログイン中'}
            </div>
          </div>
        </div>

        {/* 使用期間 */}
        <div style={{ marginTop: '16px', background: '#2a2725', borderRadius: '6px', padding: '10px 14px', display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>登録日</div>
            <div style={{ fontSize: '13px' }}>
              {createdAt ? format(createdAt, 'yyyy年M月d日', { locale: ja }) : '-'}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>使用期間</div>
            <div style={{ fontSize: '13px' }}>
              {daysSince === 0 ? '今日から！' : `${daysSince}日目`}
            </div>
          </div>
        </div>
      </div>

      <div style={{ padding: '14px 16px' }}>

        {/* 統計 */}
        <div style={sectionStyle}>
          <div style={{ padding: '10px 16px', borderBottom: '1px solid #f5f2ee', fontSize: '11px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>TOTAL STATS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            {[
              { label: '総取引件数', val: `${stats.totalTx}件`, color: '#1c1816' },
              { label: '累計収入', val: `¥${stats.totalIncome.toLocaleString()}`, color: '#2d6a4f' },
              { label: '累計支出', val: `¥${stats.totalExpense.toLocaleString()}`, color: '#c8553d' },
              { label: '累計貯金', val: `¥${stats.totalSaving.toLocaleString()}`, color: '#1d4e8f' },
            ].map((item, i) => (
              <div key={item.label} style={{
                padding: '14px 16px',
                borderBottom: i < 2 ? '1px solid #f5f2ee' : 'none',
                borderRight: i % 2 === 0 ? '1px solid #f5f2ee' : 'none',
              }}>
                <div style={{ fontSize: '11px', color: '#9a918a', marginBottom: '4px' }}>{item.label}</div>
                <div style={{ fontSize: '16px', fontWeight: '700', ...MONO, color: item.color }}>
                  {loading ? '...' : item.val}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* アカウント */}
        <div style={sectionStyle}>
          <div style={{ padding: '10px 16px', borderBottom: '1px solid #f5f2ee', fontSize: '11px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>ACCOUNT</div>

          <div style={rowStyle}>
            <div>
              <div style={{ fontSize: '12px', color: '#9a918a', marginBottom: '2px' }}>メールアドレス</div>
              <div style={{ fontSize: '14px' }}>{user.email}</div>
            </div>
            <div style={{ fontSize: '11px', color: '#9a918a', background: '#f5f2ee', padding: '3px 8px', borderRadius: '4px' }}>変更不可</div>
          </div>

          {!isGitHub && (
            <div style={{ borderBottom: '1px solid #f5f2ee' }}>
              <div style={{ ...rowStyle, borderBottom: 'none' }}>
                <div style={{ fontSize: '14px' }}>パスワード変更</div>
                <button onClick={() => setShowPwForm(!showPwForm)} style={{
                  background: 'none', border: '1px solid #e8e2da', borderRadius: '4px',
                  padding: '5px 12px', fontSize: '12px', cursor: 'pointer', color: '#4a4540',
                }}>
                  {showPwForm ? 'キャンセル' : '変更する'}
                </button>
              </div>
              {showPwForm && (
                <div style={{ padding: '0 16px 14px' }}>
                  <div style={{ marginBottom: '8px' }}>
                    <div style={{ fontSize: '11px', color: '#9a918a', marginBottom: '4px' }}>新しいパスワード（6文字以上）</div>
                    <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="新しいパスワード" style={inputStyle} />
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '11px', color: '#9a918a', marginBottom: '4px' }}>確認</div>
                    <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="もう一度入力" style={inputStyle} />
                  </div>
                  {pwMessage && (
                    <div style={{
                      fontSize: '12px', padding: '7px 10px', borderRadius: '4px', marginBottom: '8px',
                      background: pwMessageType === 'success' ? '#f2f9f5' : '#fdf5f3',
                      color: pwMessageType === 'success' ? '#2d6a4f' : '#c8553d',
                    }}>{pwMessage}</div>
                  )}
                  <button onClick={handlePasswordChange} disabled={pwLoading} style={{
                    width: '100%', padding: '10px', background: '#1c1816', color: '#fff',
                    border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer',
                  }}>
                    {pwLoading ? '変更中...' : 'パスワードを変更する'}
                  </button>
                </div>
              )}
            </div>
          )}

          {isGitHub && (
            <div style={{ ...rowStyle, borderBottom: 'none' }}>
              <div style={{ fontSize: '14px', color: '#9a918a' }}>パスワード</div>
              <div style={{ fontSize: '11px', color: '#9a918a', background: '#f5f2ee', padding: '3px 8px', borderRadius: '4px' }}>GitHub管理</div>
            </div>
          )}
        </div>

        {/* データ */}
        <div style={sectionStyle}>
          <div style={{ padding: '10px 16px', borderBottom: '1px solid #f5f2ee', fontSize: '11px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>DATA</div>
          <div style={{ ...rowStyle, borderBottom: 'none' }}>
            <div>
              <div style={{ fontSize: '14px' }}>CSVエクスポート</div>
              <div style={{ fontSize: '12px', color: '#9a918a', marginTop: '2px' }}>全取引データをCSVで書き出す</div>
            </div>
            <button onClick={handleExportCSV} disabled={exportLoading} style={{
              background: 'none', border: '1px solid #e8e2da', borderRadius: '4px',
              padding: '5px 12px', fontSize: '12px', cursor: 'pointer', color: '#4a4540',
            }}>
              {exportLoading ? '...' : '書き出す'}
            </button>
          </div>
        </div>

        {/* アプリ情報 */}
        <div style={sectionStyle}>
          <div style={{ padding: '10px 16px', borderBottom: '1px solid #f5f2ee', fontSize: '11px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>APP INFO</div>
          <div style={rowStyle}>
            <div style={{ fontSize: '14px' }}>バージョン</div>
            <div style={{ fontSize: '12px', ...MONO, color: '#9a918a' }}>v1.0.0</div>
          </div>
          <div style={{ ...rowStyle, borderBottom: 'none' }}>
            <div style={{ fontSize: '14px' }}>制作</div>
            <div style={{ fontSize: '12px', color: '#9a918a' }}>my-kakeibo · 2026</div>
          </div>
        </div>

        {/* ログアウト */}
        {!showLogoutConfirm ? (
          <button onClick={() => setShowLogoutConfirm(true)} style={{
            width: '100%', padding: '13px', background: '#fff',
            border: '1px solid #f5c4b3', borderRadius: '8px',
            fontSize: '14px', cursor: 'pointer', color: '#c8553d', marginBottom: '12px',
          }}>
            ログアウト
          </button>
        ) : (
          <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '8px', padding: '16px', marginBottom: '12px' }}>
            <div style={{ fontSize: '14px', color: '#c8553d', marginBottom: '12px', textAlign: 'center', fontWeight: '700' }}>
              本当にログアウトしますか？
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={handleLogout} style={{
                flex: 1, padding: '10px', background: '#c8553d', color: '#fff',
                border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer',
              }}>ログアウト</button>
              <button onClick={() => setShowLogoutConfirm(false)} style={{
                flex: 1, padding: '10px', background: '#f5f2ee', color: '#9a918a',
                border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer',
              }}>キャンセル</button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
