import { useEffect, useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import Cropper from 'react-easy-crop'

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
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const avatarInputRef = useRef(null)
  // クロップ用state
  const [cropSrc, setCropSrc] = useState(null)
  const [showCropModal, setShowCropModal] = useState(false)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null)
  const [displayName, setDisplayName] = useState('')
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
  const [payday, setPayday] = useState(25)
  const [creditPayday, setCreditPayday] = useState(25)
  const [salaryAmount, setSalaryAmount] = useState(0)
  const [savingsGoal, setSavingsGoal] = useState(50000)
  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [scheduleSaving, setScheduleSaving] = useState(false)
  const [scheduleMessage, setScheduleMessage] = useState('')
  const [accentSaving, setAccentSaving] = useState(false)
  const [accentMessage, setAccentMessage] = useState('')
  const [goalsSaving, setGoalsSaving] = useState(false)
  const [goalsMessage, setGoalsMessage] = useState('')
  const [savingRateGoal, setSavingRateGoal] = useState(30)
  const [showCreditInfo, setShowCreditInfo] = useState(true)
  const [carryoverEnabled, setCarryoverEnabled] = useState(false)
  const [accentColor, setAccentColor] = useState('rose')

  // ナビスタイルをstateで管理（これが修正のポイント）
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')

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
  const PALETTE = {
    rose:   { a: '#c47880', al: '#fdf0f2' },
    sky:    { a: '#5a7898', al: '#eef4fa' },
    green:  { a: '#5a8a78', al: '#eef6f2' },
    yellow: { a: '#a89a30', al: '#faf8e8' },
    orchid: { a: '#8878a8', al: '#f4f0f8' },
    blue:   { a: '#6888a8', al: '#eef4fa' },
    violet: { a: '#987878', al: '#f8f0f0' },
  }
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = P.a
  const accentLight = dm ? P.a + '20' : P.al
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
    const { data: accepted } = await supabase.from('friendships').select('*').eq('status', 'accepted').or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
    if (!accepted) return
    const friendIds = accepted.map(f => f.requester_id === userId ? f.receiver_id : f.requester_id)
    if (friendIds.length === 0) return
    const { data: profiles } = await supabase.from('profiles').select('id, display_name, avatar_emoji').in('id', friendIds)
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
    const { data: txData } = await supabase.from('transactions').select('*').eq('user_id', friend.friendId).gte('date', `${monthKey}-01`)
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
      // avatar_url が優先。なければ絵文字を使う
      if (profileData.avatar_url) {
        setAvatarUrl(profileData.avatar_url)
        setAvatar('')
      } else if (profileData.avatar_emoji) {
        setAvatar(profileData.avatar_emoji)
        setAvatarUrl(null)
      }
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

  async function saveSchedule() {
    setScheduleSaving(true)
    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      payday: parseInt(payday) || 25,
      credit_payday: parseInt(creditPayday) || 25,
      show_credit_info: showCreditInfo,
      carryover_enabled: carryoverEnabled,
    }, { onConflict: 'id' })
    setScheduleMessage(error ? '保存に失敗しました' : '✅ 保存しました！')
    setTimeout(() => setScheduleMessage(''), 2000)
    setScheduleSaving(false)
  }

  async function saveAccent() {
    setAccentSaving(true)
    const { error } = await supabase.from('profiles').update({ accent_color: accentColor }).eq('id', user.id)
    if (!error) setAppAccentColor?.(accentColor)
    setAccentMessage(error ? '保存に失敗しました' : '✅ 保存しました！')
    setTimeout(() => setAccentMessage(''), 2000)
    setAccentSaving(false)
  }

  async function saveGoals() {
    setGoalsSaving(true)
    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      salary_amount: parseInt(salaryAmount) || 0,
      savings_goal: parseInt(savingsGoal) || 0,
      saving_rate_goal: parseInt(savingRateGoal) || 30,
    }, { onConflict: 'id' })
    setGoalsMessage(error ? '保存に失敗しました' : '✅ 保存しました！')
    setTimeout(() => setGoalsMessage(''), 2000)
    setGoalsSaving(false)
  }

  async function handleAvatarSelect(emoji) {
    setAvatar(emoji)
    setAvatarUrl(null)
    setShowAvatarPicker(false)
    await supabase.from('profiles').update({ avatar_emoji: emoji, avatar_url: null }).eq('id', user.id)
  }

  // 画像選択 → クロップモーダル表示
  function handleAvatarImageUpload(e) {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 20 * 1024 * 1024) { alert('20MB以下の画像を選んでください'); return }
    const reader = new FileReader()
    reader.onload = () => {
      setCropSrc(reader.result)
      setCrop({ x: 0, y: 0 })
      setZoom(1)
      setShowAvatarPicker(false)
      setShowCropModal(true)
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  // クロップ完了コールバック
  const onCropComplete = useCallback((_, pixels) => {
    setCroppedAreaPixels(pixels)
  }, [])

  // canvas でクロップして blob を返す
  async function getCroppedBlob(imageSrc, pixelCrop) {
    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = imageSrc
    })
    const canvas = document.createElement('canvas')
    const size = 400
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    ctx.drawImage(
      image,
      pixelCrop.x, pixelCrop.y,
      pixelCrop.width, pixelCrop.height,
      0, 0, size, size
    )
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  }

  // クロップ確定 → アップロード
  async function handleCropConfirm() {
    if (!croppedAreaPixels) return
    setShowCropModal(false)
    setUploadingAvatar(true)
    try {
      const blob = await getCroppedBlob(cropSrc, croppedAreaPixels)
      const path = `${user.id}/avatar.jpg`
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
      if (upErr) throw upErr
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path)
      // キャッシュバスターを含むURL
      const url = `${publicUrl}?t=${Date.now()}`
      // profiles テーブルに保存（upsertで確実に書き込み）
      const { error: dbErr } = await supabase.from('profiles').upsert(
        { id: user.id, avatar_url: url, avatar_emoji: null },
        { onConflict: 'id' }
      )
      if (dbErr) throw new Error('DB保存失敗: ' + dbErr.message)
      setAvatarUrl(url)
      setAvatar('')
    } catch (err) {
      console.error(err)
      alert('アップロード失敗: ' + (err.message || err))
    }
    setUploadingAvatar(false)
    setCropSrc(null)
  }

  async function handleNameSave() {
    setNameSaving(true)
    await supabase.from('profiles').update({ display_name: displayName }).eq('id', user.id)
    setNameEditing(false); setNameSaving(false)
  }

  async function handlePasswordChange() {
    if (!newPassword) { setPwMessage('新しいパスワードを入力してください'); setPwMessageType('error'); return }
    if (newPassword.length < 6) { setPwMessage('6文字以上で入力してください'); setPwMessageType('error'); return }
    if (newPassword !== confirmPassword) { setPwMessage('パスワードが一致しません'); setPwMessageType('error'); return }
    setPwLoading(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) { setPwMessage('変更に失敗しました: ' + error.message); setPwMessageType('error') }
    else { setPwMessage('パスワードを変更しました！'); setPwMessageType('success'); setNewPassword(''); setConfirmPassword(''); setTimeout(() => { setPwMessage(''); setShowPwForm(false) }, 2000) }
    setPwLoading(false)
  }

  async function handleExportCSV() {
    setExportLoading(true)
    const { data } = await supabase.from('transactions').select('*').eq('user_id', user.id).order('date', { ascending: false })
    if (data) {
      const typeLabel = { income: '収入', expense: '支出', saving: '貯金', credit: 'クレカ', deferred: '後払い', payment: 'クレカ支払い', transfer_out: '振替出', transfer_in: '振替入' }
      const headers = ['日付', '種別', 'カテゴリ', 'メモ', '金額（円）', 'クレカ名', '請求月', '定期']
      const csvRows = data.map(t => [
        t.date, typeLabel[t.type] || t.type, t.category || '',
        t.memo || '', t.type === 'income' ? t.amount : -t.amount,
        t.credit_card || '', t.billing_month || '', t.is_recurring ? '定期' : '',
      ])
      const csv = [headers, ...csvRows].map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n')
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = `家計簿_全データ_${format(new Date(), 'yyyyMM')}.csv`; a.click()
    }
    setExportLoading(false)
  }

  async function handleLogout() { await supabase.auth.signOut() }

  // ナビスタイル変更：stateを更新してReactが再レンダリングするようにする
  function handleNavStyleChange(key) {
    localStorage.setItem('navStyle', key)
    setNavStyle(key)
    window.dispatchEvent(new Event('navStyleChange'))
  }

  const inputStyle = { width: '100%', height: '44px', padding: '0 14px', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', background: inputBg, outline: 'none', color: ink }
  const numInputStyle = { ...inputStyle, textAlign: 'right', WebkitAppearance: 'none', MozAppearance: 'textfield' }
  const fieldStyle = { display: 'flex', flexDirection: 'column', gap: '6px' }
  const unitInputWrapStyle = { display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: '8px' }
  const unitStyle = { fontSize: '13px', color: ink2, minWidth: '20px' }
  const sectionStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '12px', overflow: 'hidden', marginBottom: '12px' }
  const rowStyle = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: `1px solid ${border}` }
  const sectionHeaderStyle = { padding: '10px 16px', borderBottom: `1px solid ${border}`, background: accentLight, fontSize: '11px', ...MONO, color: accent, letterSpacing: '0.1em', display: 'flex', alignItems: 'center', gap: '6px' }
  const TiIcon = ({ name, size = 14 }) => <i className={`ti ti-${name}`} style={{ fontSize: size, lineHeight: 1, flexShrink: 0 }} />

  const Toggle = ({ value, onChange }) => (
    <button onClick={onChange} style={{ width: '48px', height: '26px', borderRadius: '13px', background: value ? accent : border, border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0 }}>
      <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: value ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
    </button>
  )

  const SaveBtn = ({ onSave, saving, message }) => {
    const ok = message && !message.includes('失敗')
    const err = message && message.includes('失敗')
    const bg = ok ? '#16a34a' : err ? '#dc2626' : accent
    const label = saving ? '保存中...' : ok ? '✓ 保存しました' : err ? '✗ 失敗しました' : '保存する'
    return (
      <div style={{ padding: '14px 16px' }}>
        <button onClick={onSave} disabled={saving || !!message} style={{
          width: '100%', padding: '12px', background: bg, color: '#fff',
          border: 'none', borderRadius: '12px', fontSize: '14px',
          cursor: saving || message ? 'default' : 'pointer',
          transition: 'background 0.25s ease', fontWeight: ok ? '600' : '400',
        }}>
          {label}
        </button>
      </div>
    )
  }

  // 左バー時はpaddingBottomではなくpaddingLeftを追加
  const isSideNav = navStyle === 'side'

  return (
    <div style={{
      paddingBottom: isSideNav ? '20px' : '70px',
      paddingLeft: isSideNav ? '70px' : '0',
      maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh',
      boxSizing: 'border-box',
    }}>

      {/* 非表示ファイル入力 */}
      <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarImageUpload} style={{ display: 'none' }} />

      {/* クロップモーダル（全画面） */}
      {showCropModal && cropSrc && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: '#111', display: 'flex', flexDirection: 'column' }}>

          {/* ヘッダー */}
          <div style={{
            flexShrink: 0,
            padding: '14px 20px',
            paddingTop: 'max(14px, env(safe-area-inset-top, 14px))',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            background: '#000',
          }}>
            <button onClick={() => { setShowCropModal(false); setCropSrc(null) }}
              style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', fontSize: '15px', cursor: 'pointer', padding: '6px 0' }}>
              キャンセル
            </button>
            <div style={{ color: '#fff', fontSize: '15px', fontWeight: '600' }}>範囲を選ぶ</div>
            <button onClick={handleCropConfirm}
              style={{ background: accent, border: 'none', color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer', padding: '8px 20px', borderRadius: '20px' }}>
              決定
            </button>
          </div>

          {/* クロッパー本体：画面幅の正方形ボックス → 円がヘッダー直下の中央に来る */}
          <div style={{
            flexShrink: 0,
            width: '100%',
            height: 'min(100vw, 60vh)',
            position: 'relative',
            background: '#000',
          }}>
            <Cropper
              image={cropSrc}
              crop={crop}
              zoom={zoom}
              aspect={1}
              cropShape="round"
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
              style={{
                containerStyle: { background: '#000' },
                cropAreaStyle: { border: `3px solid ${accent}`, boxShadow: '0 0 0 9999px rgba(0,0,0,0.7)' },
              }}
            />
          </div>

          {/* 残りスペース（黒背景） */}
          <div style={{ flex: 1, background: '#000' }} />

          {/* ズームスライダー＋説明（画面下部） */}
          <div style={{
            flexShrink: 0,
            padding: '20px 32px',
            paddingBottom: 'max(28px, env(safe-area-inset-bottom, 28px))',
            background: '#000',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '8px' }}>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '13px', flexShrink: 0 }}>小</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={e => setZoom(Number(e.target.value))}
                style={{ flex: 1, accentColor: accent, cursor: 'pointer' }}
              />
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '13px', flexShrink: 0 }}>大</span>
            </div>
            <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.35)', fontSize: '11px' }}>
              ドラッグで位置調整・スライダーでズーム
            </div>
          </div>
        </div>
      )}

      {/* アイコン選択モーダル */}
      {showAvatarPicker && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 400, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '48px' }}
          onClick={e => { if (e.target === e.currentTarget) setShowAvatarPicker(false) }}>
          <div style={{ background: bg, borderRadius: '20px', width: 'calc(100% - 32px)', maxWidth: '420px', overflow: 'hidden', boxShadow: '0 12px 48px rgba(0,0,0,0.4)' }}>
            {/* ヘッダー */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: `1px solid ${border}` }}>
              <div style={{ fontSize: '16px', fontWeight: '700', color: ink }}>アイコンを変える</div>
              <button onClick={() => setShowAvatarPicker(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: muted, fontSize: '24px', lineHeight: 1, padding: '0 4px' }}>×</button>
            </div>
            {/* 画像アップロード */}
            <div style={{ padding: '14px 16px', borderBottom: `1px solid ${border}` }}>
              <button onClick={() => avatarInputRef.current?.click()} style={{
                width: '100%', padding: '14px', background: dm ? '#1c2030' : '#f0ede8',
                border: `2px dashed ${border}`, borderRadius: '12px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
                color: ink, fontSize: '14px', fontWeight: '600',
              }}>
                📷 端末から写真を選ぶ
              </button>
            </div>
            {/* 絵文字グリッド */}
            <div style={{ padding: '14px 16px 20px' }}>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '10px', letterSpacing: '0.06em' }}>絵文字から選ぶ</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '6px' }}>
                {AVATAR_EMOJIS.map(emoji => (
                  <button key={emoji} onClick={() => handleAvatarSelect(emoji)} style={{
                    aspectRatio: '1', borderRadius: '10px', fontSize: '24px',
                    border: `2px solid ${avatar === emoji && !avatarUrl ? accent : 'transparent'}`,
                    background: avatar === emoji && !avatarUrl ? (dm ? '#252a3a' : '#f0ede8') : 'transparent',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    minHeight: '44px',
                  }}>
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* プロフィールカード */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 20px' }}>
        <div style={{ fontSize: '10px', ...MONO, letterSpacing: '0.1em', color: muted, marginBottom: '14px' }}>PROFILE</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '14px' }}>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div onClick={() => setShowAvatarPicker(true)} style={{ width: '68px', height: '68px', borderRadius: '50%', background: surface, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '34px', cursor: 'pointer', border: `2px solid ${border}`, overflow: 'hidden' }}>
              {uploadingAvatar
                ? <span style={{ fontSize: '12px', color: muted }}>…</span>
                : avatarUrl
                ? <img src={avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : avatar || '🐱'}
            </div>
            <div onClick={() => setShowAvatarPicker(true)} style={{ position: 'absolute', bottom: 0, right: 0, width: '24px', height: '24px', borderRadius: '50%', background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', cursor: 'pointer', border: `2px solid ${bg}` }}>📷</div>
          </div>
          <div style={{ flex: 1 }}>
            {nameEditing ? (
              <div style={{ display: 'flex', gap: '6px', marginBottom: '4px' }}>
                <input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="名前を入力..." style={{ flex: 1, padding: '4px 8px', background: surface, border: `1px solid ${border}`, borderRadius: '8px', color: ink, fontSize: '14px', outline: 'none' }} autoFocus />
                <button onClick={handleNameSave} disabled={nameSaving} style={{ padding: '4px 10px', background: accent, border: 'none', borderRadius: '8px', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>{nameSaving ? '...' : '保存'}</button>
                <button onClick={() => setNameEditing(false)} style={{ padding: '4px 8px', background: 'none', border: 'none', color: muted, fontSize: '12px', cursor: 'pointer' }}>×</button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <div style={{ fontSize: '17px', fontWeight: '700', color: ink }}>{displayName || user.user_metadata?.user_name || user.user_metadata?.name || 'ユーザー'}</div>
                <button onClick={() => setNameEditing(true)} style={{ background: 'none', border: 'none', color: muted, fontSize: '11px', cursor: 'pointer' }}>✏️</button>
              </div>
            )}
            <div style={{ fontSize: '12px', color: muted, ...MONO }}>{user.email}</div>
            <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>{isGitHub ? 'GitHubでログイン中' : 'メールでログイン中'}</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <div style={{ background: surface, borderRadius: '10px', padding: '10px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '9px', ...MONO, color: muted, marginBottom: '4px' }}>登録日</div>
            <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>{createdAt ? format(createdAt, 'yyyy年M月d日', { locale: ja }) : '-'}</div>
          </div>
          <div style={{ background: surface, borderRadius: '10px', padding: '10px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '9px', ...MONO, color: muted, marginBottom: '4px' }}>使用期間</div>
            <div style={{ fontSize: '13px', color: accent, fontWeight: '700' }}>{daysSince === 0 ? '今日から！' : `${daysSince}日目`}</div>
          </div>
        </div>
      </div>

      <style>{`@media (min-width: 768px) { .profile-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; } }`}</style>

      <div style={{ padding: '14px 16px' }}>
        <div className="profile-grid" style={{ display: 'flex', flexDirection: 'column' }}>

          {/* 左カラム：設定系 */}
          <div>

            {/* 💰 お金の日程 */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="coin" />お金の日程</div>
              <div style={{ padding: '18px 16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '16px' }}>
                  <div style={fieldStyle}>
                    <label style={{ fontSize: '12px', color: muted }}>給料日</label>
                    <div style={unitInputWrapStyle}>
                      <input type="text" inputMode="numeric" value={payday} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); if (val === '') { setPayday(''); return } const num = parseInt(val); if (num >= 1 && num <= 31) setPayday(num) }} onBlur={() => { if (!payday || payday < 1) setPayday(25) }} style={numInputStyle} />
                      <span style={unitStyle}>日</span>
                    </div>
                  </div>
                  <div style={fieldStyle}>
                    <label style={{ fontSize: '12px', color: muted }}>クレカ支払日</label>
                    <div style={unitInputWrapStyle}>
                      <input type="text" inputMode="numeric" value={creditPayday} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); if (val === '') { setCreditPayday(''); return } const num = parseInt(val); if (num >= 1 && num <= 31) setCreditPayday(num) }} onBlur={() => { if (!creditPayday || creditPayday < 1) setCreditPayday(25) }} style={{ ...numInputStyle, opacity: showCreditInfo ? 1 : 0.4 }} disabled={!showCreditInfo} />
                      <span style={unitStyle}>日</span>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '14px', borderBottom: `1px solid ${border}`, marginBottom: '14px' }}>
                  <div>
                    <div style={{ fontSize: '13px', color: ink }}>クレジットカードを使う</div>
                    <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>OFFにするとホームのクレカ表示が消えます</div>
                  </div>
                  <Toggle value={showCreditInfo} onChange={() => setShowCreditInfo(v => !v)} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '13px', color: ink }}>前月残高を繰り越す</div>
                    <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>ONにすると前月の残高をホームに表示</div>
                  </div>
                  <Toggle value={carryoverEnabled} onChange={() => setCarryoverEnabled(v => !v)} />
                </div>
              </div>
              <SaveBtn onSave={saveSchedule} saving={scheduleSaving} message={scheduleMessage} />
            </div>

            {/* 🎨 アクセントカラー */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="palette" />アクセントカラー</div>
              <div style={{ padding: '18px 16px' }}>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {[
                    { key: 'rose',   color: '#c47880', label: "Mary's Rose" },
                    { key: 'sky',    color: '#5a7898', label: 'Endless Sky' },
                    { key: 'green',  color: '#5a8a78', label: 'Gossamer Green' },
                    { key: 'yellow', color: '#a89a30', label: 'Pastel Yellow' },
                    { key: 'orchid', color: '#8878a8', label: 'Orchid Petal' },
                    { key: 'violet', color: '#987878', label: 'Hushed Violet' },
                  ].map(c => (
                    <button key={c.key} onClick={() => setAccentColor(c.key)} title={c.label} style={{ width: '40px', height: '40px', borderRadius: '50%', background: c.color, border: accentColor === c.key ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer', boxShadow: accentColor === c.key ? `0 0 0 2px ${c.color}55` : 'none', transition: 'all 0.15s' }} />
                  ))}
                </div>
              </div>
              <SaveBtn onSave={saveAccent} saving={accentSaving} message={accentMessage} />
            </div>

            {/* 📈 月の目標 */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="target" />月の目標</div>
              <div style={{ padding: '18px 16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                  <div style={fieldStyle}>
                    <label style={{ fontSize: '12px', color: muted }}>月収（手取り）</label>
                    <div style={unitInputWrapStyle}>
                      <span style={unitStyle}>¥</span>
                      <input type="text" inputMode="numeric" value={salaryAmount || ''} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); setSalaryAmount(parseInt(val) || 0) }} placeholder="180000" style={numInputStyle} />
                    </div>
                  </div>
                  <div style={fieldStyle}>
                    <label style={{ fontSize: '12px', color: muted }}>月の貯金目標</label>
                    <div style={unitInputWrapStyle}>
                      <span style={unitStyle}>¥</span>
                      <input type="text" inputMode="numeric" value={savingsGoal || ''} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); setSavingsGoal(parseInt(val) || 0) }} placeholder="50000" style={numInputStyle} />
                    </div>
                  </div>
                </div>
                <div style={fieldStyle}>
                  <label style={{ fontSize: '12px', color: muted }}>貯金率目標</label>
                  <div style={{ ...unitInputWrapStyle, maxWidth: '160px' }}>
                    <input type="text" inputMode="numeric" value={savingRateGoal} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); if (val === '') { setSavingRateGoal(''); return } const num = parseInt(val); if (num >= 1 && num <= 100) setSavingRateGoal(num) }} style={numInputStyle} />
                    <span style={unitStyle}>%</span>
                  </div>
                </div>
              </div>
              <SaveBtn onSave={saveGoals} saving={goalsSaving} message={goalsMessage} />
            </div>

          </div>

          {/* 右カラム：統計・フレンド・表示設定・アカウント */}
          <div>
            {/* 統計 */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="chart-bar" />TOTAL STATS</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                {[
                  { label: '総取引件数', val: `${stats.totalTx}件`, color: ink },
                  { label: '累計収入', val: `¥${stats.totalIncome.toLocaleString()}`, color: dm ? '#4ade80' : '#16a34a' },
                  { label: '累計支出', val: `¥${stats.totalExpense.toLocaleString()}`, color: dm ? '#f87171' : '#dc2626' },
                  { label: '累計貯金', val: `¥${stats.totalSaving.toLocaleString()}`, color: accent },
                ].map((item, i) => (
                  <div key={item.label} style={{ padding: '14px 16px', borderBottom: i < 2 ? `1px solid ${border}` : 'none', borderRight: i % 2 === 0 ? `1px solid ${border}` : 'none' }}>
                    <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>{item.label}</div>
                    <div style={{ fontSize: '16px', fontWeight: '700', ...MONO, color: item.color }}>{loading ? '...' : item.val}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* フレンド */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="users" />フレンド</div>
              {friends.length === 0 ? (
                <div style={{ padding: '20px', textAlign: 'center' }}>
                  <i className="ti ti-users" style={{ fontSize: '32px', color: muted, display: 'block', marginBottom: '6px' }} />
                  <div style={{ fontSize: '12px', color: muted }}>フレンドがいないよ</div>
                  <button onClick={() => navigate('/friends')} style={{ marginTop: '10px', padding: '6px 16px', background: accent, border: 'none', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', color: '#fff' }}>招待する</button>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '12px', padding: '14px 16px', flexWrap: 'wrap' }}>
                    {friends.map(f => (
                      <button key={f.id} onClick={() => navigate('/friends')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: accentLight, border: `2px solid ${border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px' }}>{f.avatar}</div>
                        <div style={{ fontSize: '10px', color: ink2, maxWidth: '56px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.displayName}</div>
                      </button>
                    ))}
                  </div>
                  <div style={{ padding: '0 16px 14px' }}>
                    <button onClick={() => navigate('/friends')} style={{ width: '100%', padding: '8px', background: 'none', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '12px', cursor: 'pointer', color: muted }}>フレンド管理 →</button>
                  </div>
                </>
              )}
            </div>

            {/* 表示設定 */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="device-mobile" />表示設定</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: `1px solid ${border}` }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>ダークモード</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <i className={`ti ${darkMode ? 'ti-moon' : 'ti-sun'}`} style={{ fontSize: '13px' }} />
                    {darkMode ? 'ダークモード中' : 'ライトモード中'}
                  </div>
                </div>
                <Toggle value={darkMode} onChange={toggleDarkMode} />
              </div>
              {/* ナビゲーション切替：stateで管理するので即時反映される */}
              <div style={{ padding: '13px 16px' }} className="nav-style-setting">
                <style>{`.nav-style-setting { display: block; } @media (min-width: 768px) { .nav-style-setting { display: none !important; } }`}</style>
                <div style={{ fontSize: '14px', color: ink, marginBottom: '8px' }}>ナビゲーション（スマホ）</div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {[{ key: 'bottom', label: '下バー', icon: 'layout-bottombar' }, { key: 'side', label: '左バー', icon: 'layout-sidebar' }].map(opt => {
                    const active = navStyle === opt.key
                    return (
                      <button
                        key={opt.key}
                        onClick={() => handleNavStyleChange(opt.key)}
                        style={{
                          flex: 1, padding: '10px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer',
                          border: `1px solid ${active ? accent : border}`,
                          background: active ? accent : surface,
                          color: active ? '#fff' : muted,
                          fontWeight: active ? '700' : '400',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
                        }}
                      >
                        <i className={`ti ti-${opt.icon}`} style={{ fontSize: '15px' }} />
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
                {navStyle === 'side' && (
                  <div style={{ marginTop: '8px', fontSize: '11px', color: muted, background: surface2, borderRadius: '8px', padding: '6px 10px' }}>
                    💡 左端をスワイプ、またはメニューボタンで開きます
                  </div>
                )}
              </div>
            </div>

            {/* アカウント */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="lock" />アカウント</div>
              <div style={rowStyle}>
                <div>
                  <div style={{ fontSize: '12px', color: muted, marginBottom: '2px' }}>メールアドレス</div>
                  <div style={{ fontSize: '14px', color: ink }}>{user.email}</div>
                </div>
                <div style={{ fontSize: '11px', color: muted, background: surface2, padding: '3px 8px', borderRadius: '4px' }}>変更不可</div>
              </div>
              {!isGitHub && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: showPwForm ? `1px solid ${border}` : 'none' }}>
                    <div style={{ fontSize: '14px', color: ink }}>パスワード変更</div>
                    <button onClick={() => setShowPwForm(!showPwForm)} style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '5px 12px', fontSize: '12px', cursor: 'pointer', color: ink2 }}>{showPwForm ? 'キャンセル' : '変更する'}</button>
                  </div>
                  {showPwForm && (
                    <div style={{ padding: '14px 16px' }}>
                      <div style={{ marginBottom: '8px' }}>
                        <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>新しいパスワード（6文字以上）</div>
                        <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="新しいパスワード" style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '10px' }}>
                        <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>確認</div>
                        <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="もう一度入力" style={inputStyle} />
                      </div>
                      {pwMessage && <div style={{ fontSize: '12px', padding: '7px 10px', borderRadius: '8px', marginBottom: '8px', background: pwMessageType === 'success' ? accentLight : '#fdf5f3', color: pwMessageType === 'success' ? accent : '#c8553d' }}>{pwMessage}</div>}
                      <button onClick={handlePasswordChange} disabled={pwLoading} style={{ width: '100%', padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', cursor: 'pointer' }}>{pwLoading ? '変更中...' : 'パスワードを変更する'}</button>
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
            </div>

            {/* データ */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="database" />データ</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>CSVエクスポート</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>全取引データをCSVで書き出す</div>
                </div>
                <button onClick={handleExportCSV} disabled={exportLoading} style={{ background: accent, border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '12px', cursor: 'pointer', color: '#fff' }}>{exportLoading ? '...' : '書き出す'}</button>
              </div>
            </div>

            {/* アプリ情報 */}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><TiIcon name="info-circle" />アプリ情報</div>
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
              <button onClick={() => setShowLogoutConfirm(true)} style={{ width: '100%', padding: '13px', background: surface, border: '1px solid #f5c4b3', borderRadius: '12px', fontSize: '14px', cursor: 'pointer', color: '#c8553d', marginBottom: '12px' }}>ログアウト</button>
            ) : (
              <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '12px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '14px', color: '#c8553d', marginBottom: '12px', textAlign: 'center', fontWeight: '700' }}>本当にログアウトしますか？</div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={handleLogout} style={{ flex: 1, padding: '10px', background: '#c8553d', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' }}>ログアウト</button>
                  <button onClick={() => setShowLogoutConfirm(false)} style={{ flex: 1, padding: '10px', background: surface2, color: muted, border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
                </div>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}
