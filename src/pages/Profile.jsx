import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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

export default function Profile({ session, darkMode, toggleDarkMode, setAppAccentColor }) {
  const navigate = useNavigate()
  const [stats, setStats] = useState({ totalTx: 0, totalSaving: 0, totalIncome: 0, totalExpense: 0 })
  const [loading, setLoading] = useState(true)
  const [avatar, setAvatar] = useState('🐱')
  const [displayName, setDisplayName] = useState('')
  // フレンド関連
  const [friends, setFriends] = useState([])
  const [selectedFriend, setSelectedFriend] = useState(null)
  const [friendStats, setFriendStats] = useState(null)
  const [friendModalLoading, setFriendModalLoading] = useState(false)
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

  // 設定値
  const [payday, setPayday] = useState(25)
  const [creditPayday, setCreditPayday] = useState(25)
  const [salaryAmount, setSalaryAmount] = useState(0)
  const [savingsGoal, setSavingsGoal] = useState(50000)
  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [settingSaving, setSettingSaving] = useState(false)
  const [settingMessage, setSettingMessage] = useState('')
  const [savingRateGoal, setSavingRateGoal] = useState(30)
  const [showCreditInfo, setShowCreditInfo] = useState(true)
  const [carryoverEnabled, setCarryoverEnabled] = useState(false)
  const [accentColor, setAccentColor] = useState('rose')

  const user = session.user
  const createdAt = user.created_at ? new Date(user.created_at) : null
  const daysSince = createdAt ? (() => {
    const toJSTDate = (d) => {
      const jst = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }))
      return new Date(jst.getFullYear(), jst.getMonth(), jst.getDate())
    }
    const createdJST = toJSTDate(createdAt)
    const todayJST = toJSTDate(new Date())
    return Math.floor((todayJST - createdJST) / (1000 * 60 * 60 * 24))
  })() : 0
  const isGitHub = user.app_metadata?.provider === 'github'

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const ink2 = dm ? '#a0a8b8' : '#4a4540'
  const muted = dm ? '#5a6070' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'

  useEffect(() => { fetchAll(); fetchFriends() }, [])

  async function fetchFriends() {
    const userId = user.id
    const { data: accepted } = await supabase
      .from('friendships')
      .select('*')
      .eq('status', 'accepted')
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
    if (!accepted) return
    const friendIds = accepted.map(f => f.requester_id === userId ? f.receiver_id : f.requester_id)
    if (friendIds.length === 0) return
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_emoji')
      .in('id', friendIds)
    setFriends(accepted.map(f => {
      const fid = f.requester_id === userId ? f.receiver_id : f.requester_id
      const p = profiles?.find(p => p.id === fid) || {}
      return { ...f, friendId: fid, displayName: p.display_name || 'ユーザー', avatar: p.avatar_emoji || '🐱' }
    }))
  }

  async function openFriendStats(friend) {
    setSelectedFriend(friend)
    setFriendStats(null)
    setFriendModalLoading(true)
    const monthKey = new Date().toISOString().slice(0, 7)
    const { data: txData } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', friend.friendId)
      .gte('date', `${monthKey}-01`)
    if (txData) {
      const income = txData.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      const expense = txData.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
      const saving = txData.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
      setFriendStats({ income, expense, saving, balance: income - expense - saving })
    }
    setFriendModalLoading(false)
  }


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
      if (profileData.payday) setPayday(profileData.payday)
      if (profileData.credit_payday) setCreditPayday(profileData.credit_payday)
      if (profileData.salary_amount) setSalaryAmount(profileData.salary_amount)
      if (profileData.savings_goal) setSavingsGoal(profileData.savings_goal)
      if (profileData.job_title) setJobTitle(profileData.job_title)
      if (profileData.company) setCompany(profileData.company)
      if (profileData.saving_rate_goal) setSavingRateGoal(profileData.saving_rate_goal)
      if (profileData.show_credit_info !== undefined) setShowCreditInfo(profileData.show_credit_info !== false)
      if (profileData.carryover_enabled !== undefined) setCarryoverEnabled(!!profileData.carryover_enabled)
      if (profileData.accent_color) setAccentColor(profileData.accent_color)
    }
    setLoading(false)
  }

 async function saveSettings() {
    setSettingSaving(true)
    // まず基本設定を保存
    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      payday: parseInt(payday) || 25,
      credit_payday: parseInt(creditPayday) || 25,
      salary_amount: parseInt(salaryAmount) || 0,
      savings_goal: parseInt(savingsGoal) || 0,
      saving_rate_goal: parseInt(savingRateGoal) || 30,
    }, { onConflict: 'id' })

    // show_credit_info/carryover_enabledは別途（カラムがない場合もある）
    if (!error) {
      await supabase.from('profiles').update({
        show_credit_info: showCreditInfo,
        carryover_enabled: carryoverEnabled,
        accent_color: accentColor,
      }).eq('id', user.id).then(() => {})
    }

    if (error) {
      setSettingMessage('保存に失敗しました')
    } else {
      setAppAccentColor?.(accentColor)
      setSettingMessage('✅ 保存しました！')
    }
    setTimeout(() => setSettingMessage(''), 2000)
    setSettingSaving(false)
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
  width: '100%',
  height: '44px',
  padding: '0 14px',
  border: `1px solid ${border}`,
  borderRadius: '12px',
  fontSize: '15px',
  background: inputBg,
  outline: 'none',
  color: ink,
}

const numInputStyle = {
  ...inputStyle,
  width: '100%',
  textAlign: 'right',
  WebkitAppearance: 'none',
  MozAppearance: 'textfield',
}

const fieldStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
}

const unitInputWrapStyle = {
  display: 'grid',
  gridTemplateColumns: '1fr auto',
  alignItems: 'center',
  gap: '8px',
}

const unitStyle = {
  fontSize: '13px',
  color: ink2,
  minWidth: '20px',
}
  const sectionStyle = {
    background: surface, border: `1px solid ${border}`,
    borderRadius: '8px', overflow: 'hidden', marginBottom: '12px',
  }
  const rowStyle = {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '13px 16px', borderBottom: `1px solid ${dm ? '#1c2030' : '#f5f2ee'}`,
  }
  const sectionHeaderStyle = {
    padding: '10px 16px', borderBottom: `1px solid ${border}`,
    fontSize: '11px', ...MONO, color: muted, letterSpacing: '0.1em',
  }

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh' }}>

      {/* 絵文字ピッカー */}
      {showAvatarPicker && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-end' }}>
          <div style={{ background: bg, borderRadius: '12px 12px 0 0', width: '100%', maxWidth: '480px', margin: '0 auto', padding: '20px 16px 32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>アイコンを選ぶ</div>
              <button onClick={() => setShowAvatarPicker(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted }}>×</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '8px' }}>
              {AVATAR_EMOJIS.map(emoji => (
                <button key={emoji} onClick={() => handleAvatarSelect(emoji)} style={{
                  background: avatar === emoji ? '#1c1816' : surface,
                  border: `1px solid ${border}`, borderRadius: '8px',
                  fontSize: '22px', padding: '8px 4px', cursor: 'pointer',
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
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div onClick={() => setShowAvatarPicker(true)} style={{
              width: '64px', height: '64px', borderRadius: '50%',
              background: '#2a2725', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: '32px', cursor: 'pointer',
              border: '2px solid #444',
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
              {jobTitle && <span style={{ marginLeft: '8px' }}>· {jobTitle}</span>}
            </div>
          </div>
        </div>

        <div style={{ marginTop: '16px', background: '#2a2725', borderRadius: '6px', padding: '10px 14px', display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>登録日</div>
            <div style={{ fontSize: '13px' }}>{createdAt ? format(createdAt, 'yyyy年M月d日', { locale: ja }) : '-'}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>使用期間</div>
            <div style={{ fontSize: '13px' }}>{daysSince === 0 ? '今日から！' : `${daysSince}日目`}</div>
          </div>
        </div>
      </div>

      <style>{`
        @media (min-width: 768px) {
          .profile-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
        }
      `}</style>

      <div style={{ padding: '14px 16px' }}>
        <div className="profile-grid" style={{ display: 'flex', flexDirection: 'column' }}>

        {/* 左カラム：STATS + SETTINGS */}
        <div>

        {/* 統計 */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>TOTAL STATS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            {[
              { label: '総取引件数', val: `${stats.totalTx}件`, color: ink },
              { label: '累計収入', val: `¥${stats.totalIncome.toLocaleString()}`, color: '#2d6a4f' },
              { label: '累計支出', val: `¥${stats.totalExpense.toLocaleString()}`, color: '#c8553d' },
              { label: '累計貯金', val: `¥${stats.totalSaving.toLocaleString()}`, color: '#1d4e8f' },
            ].map((item, i) => (
              <div key={item.label} style={{
                padding: '14px 16px',
                borderBottom: i < 2 ? `1px solid ${border}` : 'none',
                borderRight: i % 2 === 0 ? `1px solid ${border}` : 'none',
              }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>{item.label}</div>
                <div style={{ fontSize: '16px', fontWeight: '700', ...MONO, color: item.color }}>
                  {loading ? '...' : item.val}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 個人設定 */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>SETTINGS</div>

                      {/* 給料日・クレカ支払日 */}
            <div style={{ padding: '18px 16px', borderBottom: `1px solid ${border}` }}>
              <div style={{ fontSize: '14px', color: ink, fontWeight: '700', marginBottom: '14px' }}>
                💰 お金の日程
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div style={fieldStyle}>
                  <label style={{ fontSize: '12px', color: muted }}>給料日</label>
                  <div style={unitInputWrapStyle}>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={payday}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9]/g, '')
                        if (val === '') { setPayday(''); return }
                        const num = parseInt(val)
                        if (num >= 1 && num <= 31) setPayday(num)
                      }}
                      onBlur={() => { if (!payday || payday < 1) setPayday(25) }}
                      style={numInputStyle}
                    />
                    <span style={unitStyle}>日</span>
                  </div>
                </div>

                <div style={fieldStyle}>
                  <label style={{ fontSize: '12px', color: muted }}>クレカ支払日</label>
                  <div style={unitInputWrapStyle}>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={creditPayday}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9]/g, '')
                        if (val === '') { setCreditPayday(''); return }
                        const num = parseInt(val)
                        if (num >= 1 && num <= 31) setCreditPayday(num)
                      }}
                      onBlur={() => { if (!creditPayday || creditPayday < 1) setCreditPayday(25) }}
                      style={{ ...numInputStyle, opacity: showCreditInfo ? 1 : 0.4 }}
                      disabled={!showCreditInfo}
                    />
                    <span style={unitStyle}>日</span>
                  </div>
                </div>
              </div>

              {/* クレカ使用設定 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' }}>
                <div>
                  <div style={{ fontSize: '13px', color: ink }}>クレジットカードを使う</div>
                  <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>OFFにするとホームのクレカ表示が消えます</div>
                </div>
                <button onClick={() => setShowCreditInfo(v => !v)} style={{
                  width: '48px', height: '26px', borderRadius: '13px',
                  background: showCreditInfo ? '#2d6a4f' : '#e8e2da',
                  border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0,
                }}>
                  <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: showCreditInfo ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                </button>
              </div>

              {/* 前月繰越設定 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' }}>
                <div>
                  <div style={{ fontSize: '13px', color: ink }}>前月残高を繰り越す</div>
                  <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>ONにすると前月の残高をホームに表示</div>
                </div>
                <button onClick={() => setCarryoverEnabled(v => !v)} style={{
                  width: '48px', height: '26px', borderRadius: '13px',
                  background: carryoverEnabled ? '#2d6a4f' : '#e8e2da',
                  border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0,
                }}>
                  <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: carryoverEnabled ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                </button>
              </div>
            </div>

            {/* アクセントカラー */}
            <div style={{ padding: '18px 16px', borderBottom: `1px solid ${border}` }}>
              <div style={{ fontSize: '14px', fontWeight: '600', color: ink, marginBottom: '12px' }}>🎨 アクセントカラー</div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {[
                  { key: 'rose',   color: '#c47880', label: 'Mary\'s Rose' },
                  { key: 'sky',    color: '#5a7898', label: 'Endless Sky' },
                  { key: 'green',  color: '#5a8a78', label: 'Gossamer Green' },
                  { key: 'yellow', color: '#a89a30', label: 'Pastel Yellow' },
                  { key: 'orchid', color: '#8878a8', label: 'Orchid Petal' },
                  { key: 'violet', color: '#987878', label: 'Hushed Violet' },
                ].map(c => (
                  <button key={c.key} onClick={() => setAccentColor(c.key)} style={{
                    width: '36px', height: '36px', borderRadius: '50%', background: c.color,
                    border: accentColor === c.key ? `3px solid ${ink}` : '3px solid transparent',
                    cursor: 'pointer', boxShadow: accentColor === c.key ? `0 0 0 2px ${c.color}40` : 'none',
                    transition: 'border-color 0.15s',
                  }} title={c.label} />
                ))}
              </div>
            </div>

            {/* 目標金額 */}
            <div style={{ padding: '18px 16px', borderBottom: `1px solid ${border}` }}>
              <div style={{ fontSize: '14px', color: ink, fontWeight: '700', marginBottom: '14px' }}>
                📈 月の目標
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                <div style={fieldStyle}>
                  <label style={{ fontSize: '12px', color: muted }}>月収（手取り）</label>
                  <div style={unitInputWrapStyle}>
                    <span style={unitStyle}>¥</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={salaryAmount || ''}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9]/g, '')
                        setSalaryAmount(parseInt(val) || 0)
                      }}
                      placeholder="180000"
                      style={numInputStyle}
                    />
                  </div>
                </div>

                <div style={fieldStyle}>
                  <label style={{ fontSize: '12px', color: muted }}>月の貯金目標</label>
                  <div style={unitInputWrapStyle}>
                    <span style={unitStyle}>¥</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={savingsGoal || ''}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9]/g, '')
                        setSavingsGoal(parseInt(val) || 0)
                      }}
                      placeholder="50000"
                      style={numInputStyle}
                    />
                  </div>
                </div>
              </div>

              <div style={fieldStyle}>
                <label style={{ fontSize: '12px', color: muted }}>貯金率目標</label>
                <div style={{ ...unitInputWrapStyle, maxWidth: '160px' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={savingRateGoal}
                    onChange={e => {
                      const val = e.target.value.replace(/[^0-9]/g, '')
                      if (val === '') { setSavingRateGoal(''); return }
                      const num = parseInt(val)
                      if (num >= 1 && num <= 100) setSavingRateGoal(num)
                    }}
                    style={numInputStyle}
                  />
                  <span style={unitStyle}>%</span>
                </div>
              </div>
            </div>
          {/* 保存ボタン */}
          <div style={{ padding: '14px 16px' }}>
            {settingMessage && (
              <div style={{ fontSize: '12px', color: '#2d6a4f', background: '#f2f9f5', padding: '7px 10px', borderRadius: '4px', marginBottom: '8px', textAlign: 'center' }}>
                {settingMessage}
              </div>
            )}
            <button onClick={saveSettings} disabled={settingSaving} style={{
              width: '100%', padding: '12px', background: '#1c1816', color: '#fff',
              border: 'none', borderRadius: '6px', fontSize: '14px', cursor: 'pointer',
              opacity: settingSaving ? 0.7 : 1,
            }}>
              {settingSaving ? '保存中...' : '設定を保存する'}
            </button>
          </div>
        </div>

        {/* 表示設定（ダークモード） */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>DISPLAY</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: `1px solid ${border}` }}>
            <div>
              <div style={{ fontSize: '14px', color: ink }}>ダークモード</div>
              <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>
                {darkMode ? '🌙 ダークモード中' : '☀️ ライトモード中'}
              </div>
            </div>
            <button onClick={toggleDarkMode} style={{
              width: '48px', height: '26px', borderRadius: '13px',
              background: darkMode ? '#2d6a4f' : '#e8e2da',
              border: 'none', cursor: 'pointer', position: 'relative',
              transition: 'background 0.3s', flexShrink: 0,
            }}>
              <div style={{
                width: '20px', height: '20px', borderRadius: '50%',
                background: '#fff', position: 'absolute',
                top: '3px', left: darkMode ? '25px' : '3px',
                transition: 'left 0.3s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
              }} />
            </button>
          </div>

          {/* ナビスタイル切り替え（スマホのみ表示） */}
          <div style={{ padding: '13px 16px' }} className="nav-style-setting">
            <style>{`.nav-style-setting { display: block; } @media (min-width: 768px) { .nav-style-setting { display: none !important; } }`}</style>
            <div style={{ fontSize: '14px', color: ink, marginBottom: '8px' }}>ナビゲーション（スマホ）</div>
            <div style={{ display: 'flex', gap: '8px' }}>
              {[
                { key: 'bottom', label: '⬇️ 下バー' },
                { key: 'side', label: '◀️ 左バー' },
              ].map(opt => {
                const current = localStorage.getItem('navStyle') || 'bottom'
                const active = current === opt.key
                return (
                  <button key={opt.key} onClick={() => {
                    localStorage.setItem('navStyle', opt.key)
                    window.dispatchEvent(new Event('navStyleChange'))
                  }} style={{
                    flex: 1, padding: '10px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${active ? ink : border}`,
                    background: active ? ink : surface,
                    color: active ? (dm ? '#0d0f14' : '#fff') : muted,
                    fontWeight: active ? '700' : '400',
                  }}>{opt.label}</button>
                )
              })}
            </div>
          </div>
        </div>

        {/* アカウント */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>ACCOUNT</div>
          <div style={rowStyle}>
            <div>
              <div style={{ fontSize: '12px', color: muted, marginBottom: '2px' }}>メールアドレス</div>
              <div style={{ fontSize: '14px', color: ink }}>{user.email}</div>
            </div>
            <div style={{ fontSize: '11px', color: muted, background: surface2, padding: '3px 8px', borderRadius: '4px' }}>変更不可</div>
          </div>

          {!isGitHub && (
            <div style={{ borderBottom: `1px solid ${border}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
                <div style={{ fontSize: '14px', color: ink }}>パスワード変更</div>
                <button onClick={() => setShowPwForm(!showPwForm)} style={{
                  background: 'none', border: `1px solid ${border}`, borderRadius: '4px',
                  padding: '5px 12px', fontSize: '12px', cursor: 'pointer', color: ink2,
                }}>
                  {showPwForm ? 'キャンセル' : '変更する'}
                </button>
              </div>
              {showPwForm && (
                <div style={{ padding: '0 16px 14px' }}>
                  <div style={{ marginBottom: '8px' }}>
                    <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>新しいパスワード（6文字以上）</div>
                    <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="新しいパスワード" style={inputStyle} />
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>確認</div>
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
              <div style={{ fontSize: '14px', color: muted }}>パスワード</div>
              <div style={{ fontSize: '11px', color: muted, background: surface2, padding: '3px 8px', borderRadius: '4px' }}>GitHub管理</div>
            </div>
          )}
        </div>{/* SETTINGSセクション end */}

        </div>{/* 左カラム end */}

        {/* 右カラム：FRIENDS + DATA + ログアウト */}
        <div>

        {/* フレンド */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>FRIENDS</div>
          {friends.length === 0 ? (
            <div style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '24px', marginBottom: '6px' }}>👥</div>
              <div style={{ fontSize: '12px', color: muted }}>フレンドがいないよ</div>
              <button onClick={() => navigate('/friends')} style={{
                marginTop: '10px', padding: '6px 16px', background: 'none',
                border: `1px solid ${border}`, borderRadius: '4px',
                fontSize: '12px', cursor: 'pointer', color: ink2,
              }}>招待する</button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '12px', padding: '12px 16px', flexWrap: 'wrap' }}>
                {friends.map(f => (
                  <button key={f.id} onClick={() => navigate('/friends')} style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px',
                    background: 'none', border: 'none', cursor: 'pointer', padding: '4px',
                  }}>
                    <div style={{
                      width: '48px', height: '48px', borderRadius: '50%',
                      background: surface2, border: `1px solid ${border}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px',
                    }}>{f.avatar}</div>
                    <div style={{ fontSize: '10px', color: ink2, maxWidth: '56px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.displayName}</div>
                  </button>
                ))}
              </div>
              <div style={{ padding: '0 16px 12px' }}>
                <button onClick={() => navigate('/friends')} style={{
                  width: '100%', padding: '8px', background: 'none',
                  border: `1px solid ${border}`, borderRadius: '4px',
                  fontSize: '12px', cursor: 'pointer', color: muted,
                }}>フレンド管理 →</button>
              </div>
            </>
          )}
        </div>

        {/* フレンド収支モーダル */}
        {selectedFriend && (
          <div style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
            zIndex: 200,
          }} onClick={() => setSelectedFriend(null)}>
            <div onClick={e => e.stopPropagation()} style={{
              background: surface, borderRadius: '16px 16px 0 0',
              padding: '20px', width: '100%', maxWidth: '480px',
              maxHeight: '80vh', overflowY: 'auto',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ fontSize: '32px' }}>{selectedFriend.avatar}</div>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: ink }}>{selectedFriend.displayName}</div>
                    <div style={{ fontSize: '11px', color: muted, fontFamily: 'monospace' }}>
                      {new Date().getFullYear()}年{new Date().getMonth()+1}月の収支
                    </div>
                  </div>
                </div>
                <button onClick={() => setSelectedFriend(null)} style={{
                  background: 'none', border: 'none', color: muted, fontSize: '20px', cursor: 'pointer',
                }}>×</button>
              </div>
              {friendModalLoading ? (
                <div style={{ textAlign: 'center', padding: '24px', color: muted, fontSize: '13px' }}>読み込み中...</div>
              ) : friendStats ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {[
                    { label: '収入', val: friendStats.income, color: '#34d399' },
                    { label: '支出', val: friendStats.expense, color: '#f87171' },
                    { label: '貯金', val: friendStats.saving, color: '#60a5fa' },
                    { label: '手元残高', val: friendStats.balance, color: friendStats.balance >= 0 ? '#34d399' : '#f87171' },
                  ].map(item => (
                    <div key={item.label} style={{
                      background: surface2, borderRadius: '8px', padding: '14px 16px',
                      border: `1px solid ${border}`,
                    }}>
                      <div style={{ fontSize: '10px', color: muted, marginBottom: '4px', fontFamily: 'monospace' }}>{item.label}</div>
                      <div style={{ fontSize: '18px', fontWeight: '700', color: item.color, fontFamily: 'monospace' }}>
                        ¥{item.val.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '24px', color: muted, fontSize: '13px' }}>データなし</div>
              )}
            </div>
          </div>
        )}

        {/* データ */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>DATA</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
            <div>
              <div style={{ fontSize: '14px', color: ink }}>CSVエクスポート</div>
              <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>全取引データをCSVで書き出す</div>
            </div>
            <button onClick={handleExportCSV} disabled={exportLoading} style={{
              background: 'none', border: `1px solid ${border}`, borderRadius: '4px',
              padding: '5px 12px', fontSize: '12px', cursor: 'pointer', color: ink2,
            }}>
              {exportLoading ? '...' : '書き出す'}
            </button>
          </div>
        </div>

        {/* アプリ情報 */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>APP INFO</div>
          <div style={rowStyle}>
            <div style={{ fontSize: '14px', color: ink }}>バージョン</div>
            <div style={{ fontSize: '12px', ...MONO, color: muted }}>v1.0.0</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
            <div style={{ fontSize: '14px', color: ink }}>制作</div>
            <div style={{ fontSize: '12px', color: muted }}>my-kakeibo · 2026</div>
          </div>
        </div>

        {/* ログアウト */}
        {!showLogoutConfirm ? (
          <button onClick={() => setShowLogoutConfirm(true)} style={{
            width: '100%', padding: '13px', background: surface,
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
              <button onClick={handleLogout} style={{ flex: 1, padding: '10px', background: '#c8553d', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer' }}>ログアウト</button>
              <button onClick={() => setShowLogoutConfirm(false)} style={{ flex: 1, padding: '10px', background: surface2, color: muted, border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
            </div>
          </div>
        )}

        </div>{/* 右カラム end */}
        </div>{/* profile-grid end */}
      </div>
    </div>
  )
}
