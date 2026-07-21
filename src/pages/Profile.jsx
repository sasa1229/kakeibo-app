import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { getTheme } from '../lib/theme'
import app from '../../package.json'

const MONO = { fontFamily: 'monospace' }
const CROP_SIZE = 240
const OUT_SIZE = 200

const AVATAR_EMOJIS = [
  '🐱','🐶','🐰','🐻','🐼','🐨','🦊','🐯',
  '🐸','🐧','🦁','🐮','🐷','🐹','🦝','🐺',
  '🌸','🌺','🌻','🌹','🍀','🌈','⭐','🌙',
  '🍎','🍓','🍒','🍑','🥝','🍋','🍇','🍉',
  '💎','👑','🎀','🎸','🎨','📚','✈️','🗼',
]

function PencilIcon({ size = 12, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flexShrink: 0 }}>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
    </svg>
  )
}

function SunIcon({ size = 14, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
      <circle cx="12" cy="12" r="5"/>
      <line x1="12" y1="1" x2="12" y2="3"/>
      <line x1="12" y1="21" x2="12" y2="23"/>
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
      <line x1="1" y1="12" x2="3" y2="12"/>
      <line x1="21" y1="12" x2="23" y2="12"/>
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
    </svg>
  )
}

function MoonIcon({ size = 14, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>
  )
}

export default function Profile({ session, darkMode, toggleDarkMode, setAppAccentColor }) {
  const navigate = useNavigate()
  const [stats, setStats] = useState({ totalTx: 0, totalSaving: 0, totalIncome: 0, totalExpense: 0 })
  const [loading, setLoading] = useState(true)
  const [avatar, setAvatar] = useState('🐱')
  const [displayName, setDisplayName] = useState('')
  const [friends, setFriends] = useState([])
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
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [showCropEditor, setShowCropEditor] = useState(false)
  const [cropImageSrc, setCropImageSrc] = useState('')
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 })
  const [cropScale, setCropScale] = useState(1)
  const [cropDragStart, setCropDragStart] = useState(null)
  const [cropSaving, setCropSaving] = useState(false)
  const fileInputRef = useRef(null)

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

  const { dm, accent, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink2 = dm ? '#a0a8b8' : '#4a4540'
  const muted = dm ? '#5a6070' : '#9a918a'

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
    setAvatar(emoji); setShowAvatarPicker(false)
    await supabase.from('profiles').update({ avatar_emoji: emoji }).eq('id', user.id)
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
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) { setPwMessage('変更に失敗しました: ' + error.message); setPwMessageType('error') }
      else { setPwMessage('パスワードを変更しました！'); setPwMessageType('success'); setNewPassword(''); setConfirmPassword(''); setTimeout(() => { setPwMessage(''); setShowPwForm(false) }, 2000) }
    } catch (e) {
      setPwMessage('通信エラーが発生しました'); setPwMessageType('error')
    } finally {
      setPwLoading(false)
    }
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

  function handleNavStyleChange(key) {
    localStorage.setItem('navStyle', key)
    setNavStyle(key)
    window.dispatchEvent(new Event('navStyleChange'))
  }

  function handleFileSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    const reader = new FileReader()
    reader.onload = (ev) => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 800
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const resizedSrc = canvas.toDataURL('image/jpeg', 0.92)
        const initScale = Math.max(CROP_SIZE / canvas.width, CROP_SIZE / canvas.height)
        setCropImageSrc(resizedSrc)
        setCropScale(initScale)
        setCropOffset({ x: 0, y: 0 })
        setShowAvatarPicker(false)
        setShowCropEditor(true)
      }
      img.src = ev.target.result
    }
    reader.readAsDataURL(file)
  }

  async function handleCropSave() {
    if (!cropImageSrc) return
    setCropSaving(true)
    const img = new Image()
    img.src = cropImageSrc
    await new Promise(r => { img.onload = r; if (img.complete) r() })
    const canvas = document.createElement('canvas')
    canvas.width = OUT_SIZE
    canvas.height = OUT_SIZE
    const ctx = canvas.getContext('2d')
    ctx.beginPath()
    ctx.arc(OUT_SIZE / 2, OUT_SIZE / 2, OUT_SIZE / 2, 0, Math.PI * 2)
    ctx.clip()
    const ratio = OUT_SIZE / CROP_SIZE
    const dw = img.naturalWidth * cropScale * ratio
    const dh = img.naturalHeight * cropScale * ratio
    const dx = OUT_SIZE / 2 + cropOffset.x * ratio - dw / 2
    const dy = OUT_SIZE / 2 + cropOffset.y * ratio - dh / 2
    ctx.drawImage(img, dx, dy, dw, dh)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88)
    await supabase.from('profiles').update({ avatar_emoji: dataUrl }).eq('id', user.id)
    setAvatar(dataUrl)
    setShowCropEditor(false)
    setCropImageSrc('')
    setCropSaving(false)
  }

  function handleCropPointerDown(e) {
    const point = e.touches ? e.touches[0] : e
    setCropDragStart({ x: point.clientX, y: point.clientY, ox: cropOffset.x, oy: cropOffset.y })
  }

  function handleCropPointerMove(e) {
    if (!cropDragStart) return
    const point = e.touches ? e.touches[0] : e
    const dx = point.clientX - cropDragStart.x
    const dy = point.clientY - cropDragStart.y
    setCropOffset({ x: cropDragStart.ox + dx, y: cropDragStart.oy + dy })
  }

  function handleCropPointerUp() { setCropDragStart(null) }

  function handleCropWheel(e) {
    e.preventDefault()
    const delta = e.deltaY > 0 ? 0.92 : 1.08
    setCropScale(s => Math.max(0.1, Math.min(12, s * delta)))
  }

  function SectionIcon({ type }) {
    const p = { width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', style: { display: 'block', flexShrink: 0 } }
    switch (type) {
      case 'coin': return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5C10.1 8.6 11 8 12 8a2.5 2.5 0 0 1 0 5c-1.4 0-2.5 1.1-2.5 2.5a2.5 2.5 0 0 0 5 0"/></svg>
      case 'palette': return <svg {...p}><circle cx="12" cy="12" r="10"/><circle cx="8.5" cy="14" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14" r="1.2" fill="currentColor" stroke="none"/></svg>
      case 'target': return <svg {...p}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>
      case 'chart': return <svg {...p}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>
      case 'friends': return <svg {...p}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
      case 'display': return <svg {...p}><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
      case 'lock': return <svg {...p}><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      case 'database': return <svg {...p}><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
      case 'info': return <svg {...p}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8" strokeWidth="2.2"/></svg>
      default: return null
    }
  }

  const inputStyle = { width: '100%', height: '44px', padding: '0 14px', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', background: inputBg, outline: 'none', color: ink }
  const numInputStyle = { ...inputStyle, textAlign: 'right', WebkitAppearance: 'none', MozAppearance: 'textfield' }
  const fieldStyle = { display: 'flex', flexDirection: 'column', gap: '6px' }
  const unitInputWrapStyle = { display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: '8px' }
  const unitStyle = { fontSize: '13px', color: ink2, minWidth: '20px' }
  const sectionStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '12px', overflow: 'hidden', marginBottom: '12px' }
  const rowStyle = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: `1px solid ${border}` }
  const sectionHeaderStyle = { padding: '10px 16px', borderBottom: `1px solid ${border}`, background: accentLight, fontSize: '13px', fontWeight: '600', color: accent, display: 'flex', alignItems: 'center', gap: '6px' }

  const Toggle = ({ value, onChange }) => (
    <button onClick={onChange} style={{ width: '48px', height: '26px', borderRadius: '13px', background: value ? accent : border, border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0 }}>
      <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: value ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
    </button>
  )

  const SaveBtn = ({ onSave, saving, message }) => {
    const ok = message && !message.includes('失敗')
    const err = message && message.includes('失敗')
    const btnBg = ok ? '#16a34a' : err ? '#dc2626' : accent
    const label = saving ? '保存中...' : ok ? '✓ 保存しました' : err ? '✗ 失敗しました' : '保存する'
    return (
      <div style={{ padding: '14px 16px' }}>
        <button onClick={onSave} disabled={saving || !!message} style={{ width: '100%', padding: '12px', background: btnBg, color: '#fff', border: 'none', borderRadius: '12px', fontSize: '14px', cursor: saving || message ? 'default' : 'pointer', transition: 'background 0.25s ease', fontWeight: ok ? '600' : '400' }}>
          {label}
        </button>
      </div>
    )
  }

  const isSideNav = navStyle === 'side'
  const avatarIsImage = avatar && avatar.startsWith('data:')

  return (
    <div style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFileSelect} />

      {/* 絵文字ピッカー */}
      {showAvatarPicker && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '16px' }}>
          <div style={{ background: bg, borderRadius: '16px', width: '100%', maxWidth: '400px', padding: '20px 16px 24px', marginTop: '20px', marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>アイコンを選ぶ</div>
              <button onClick={() => setShowAvatarPicker(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted }}>×</button>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              style={{ width: '100%', padding: '10px', marginBottom: '12px', background: accentLight, border: `1px dashed ${accent}`, borderRadius: '10px', color: accent, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              写真をアップロード
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '8px' }}>
              {AVATAR_EMOJIS.map(emoji => (
                <button key={emoji} onClick={() => handleAvatarSelect(emoji)} style={{ background: avatar === emoji ? accent : surface, border: `1px solid ${border}`, borderRadius: '8px', fontSize: '22px', padding: '8px 4px', cursor: 'pointer' }}>
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 画像クロップエディタ */}
      {showCropEditor && cropImageSrc && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.88)', zIndex: 300, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ color: '#fff', fontSize: '14px', fontWeight: '700', marginBottom: '8px' }}>アイコン画像を編集</div>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', marginBottom: '20px' }}>ドラッグで位置を調整・スクロールでズーム</div>
          <div
            style={{ width: `${CROP_SIZE}px`, height: `${CROP_SIZE}px`, borderRadius: '50%', overflow: 'hidden', position: 'relative', cursor: cropDragStart ? 'grabbing' : 'grab', border: `3px solid ${accent}`, touchAction: 'none', flexShrink: 0 }}
            onMouseDown={handleCropPointerDown}
            onMouseMove={handleCropPointerMove}
            onMouseUp={handleCropPointerUp}
            onMouseLeave={handleCropPointerUp}
            onTouchStart={handleCropPointerDown}
            onTouchMove={handleCropPointerMove}
            onTouchEnd={handleCropPointerUp}
            onWheel={handleCropWheel}
          >
            <img
              src={cropImageSrc}
              alt=""
              draggable={false}
              style={{ position: 'absolute', top: '50%', left: '50%', transform: `translate(calc(-50% + ${cropOffset.x}px), calc(-50% + ${cropOffset.y}px)) scale(${cropScale})`, transformOrigin: 'center', maxWidth: 'none', userSelect: 'none', pointerEvents: 'none' }}
            />
          </div>
          <div style={{ marginTop: '20px', width: `${CROP_SIZE}px`, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            <input type="range" min="0.2" max="10" step="0.05" value={cropScale} onChange={e => setCropScale(parseFloat(e.target.value))} style={{ flex: 1, accentColor: accent }} />
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </div>
          <div style={{ display: 'flex', gap: '12px', marginTop: '24px', width: `${CROP_SIZE}px` }}>
            <button onClick={() => { setShowCropEditor(false); setCropImageSrc('') }} style={{ flex: 1, padding: '12px', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '12px', color: '#fff', fontSize: '14px', cursor: 'pointer' }}>
              キャンセル
            </button>
            <button onClick={handleCropSave} disabled={cropSaving} style={{ flex: 1, padding: '12px', background: accent, border: 'none', borderRadius: '12px', color: '#fff', fontSize: '14px', cursor: cropSaving ? 'default' : 'pointer', fontWeight: '600' }}>
              {cropSaving ? '保存中...' : 'この範囲で決定'}
            </button>
          </div>
        </div>
      )}

      {/* プロフィールカード */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '14px' }}>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div
              onClick={() => setShowAvatarPicker(true)}
              style={{ width: '64px', height: '64px', borderRadius: '50%', background: surface, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '32px', cursor: 'pointer', border: `2px solid ${border}`, overflow: 'hidden' }}
            >
              {avatarIsImage
                ? <img src={avatar} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : avatar}
            </div>
            <div
              onClick={() => setShowAvatarPicker(true)}
              style={{ position: 'absolute', bottom: 0, right: 0, width: '22px', height: '22px', borderRadius: '50%', background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', border: `2px solid ${bg}`, color: '#fff' }}
            >
              <PencilIcon size={11} color="#fff" />
            </div>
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
                <button onClick={() => setNameEditing(true)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}>
                  <PencilIcon size={13} color={muted} />
                </button>
              </div>
            )}
            <div style={{ fontSize: '12px', color: muted, ...MONO }}>{user.email}</div>
            <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>{isGitHub ? 'GitHubでログイン中' : 'メールでログイン中'}</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <div style={{ background: surface, borderRadius: '10px', padding: '10px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>登録日</div>
            <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>{createdAt ? format(createdAt, 'yyyy年M月d日', { locale: ja }) : '-'}</div>
          </div>
          <div style={{ background: surface, borderRadius: '10px', padding: '10px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>使用期間</div>
            <div style={{ fontSize: '13px', color: accent, fontWeight: '700' }}>{daysSince === 0 ? '今日から！' : `${daysSince}日目`}</div>
          </div>
        </div>
      </div>

      {/* クイックアクセスカード */}
      <div style={{ padding: '14px 16px 6px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          {[
            { path: '/list',     label: '明細',     sub: '収支の一覧',     iconType: 'list' },
            { path: '/goals',    label: '目標',     sub: '予算・目標設定', iconType: 'target' },
            { path: '/friends',  label: 'フレンド', sub: '家計を共有',     iconType: 'friends' },
            { path: '/analysis', label: '分析',     sub: '支出を分析',     iconType: 'chart' },
          ].map(card => {
            const qiProps = { width: 22, height: 22, fill: 'none', stroke: accent, strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24' }
            const cardIcon = (() => {
              switch (card.iconType) {
                case 'list': return <svg {...qiProps}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3" cy="6" r="1.5" fill={accent} stroke="none"/><circle cx="3" cy="12" r="1.5" fill={accent} stroke="none"/><circle cx="3" cy="18" r="1.5" fill={accent} stroke="none"/></svg>
                case 'target': return <svg {...qiProps}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill={accent} stroke="none"/></svg>
                case 'friends': return <svg {...qiProps}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                case 'chart': return <svg {...qiProps}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>
                default: return null
              }
            })()
            return (
              <button key={card.path} onClick={() => navigate(card.path)} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 12px', background: surface, border: `1px solid ${border}`, borderRadius: '12px', cursor: 'pointer', textAlign: 'left', transition: 'opacity 0.1s' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: accentLight, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {cardIcon}
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: ink }}>{card.label}</div>
                  <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>{card.sub}</div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <style>{`@media (min-width: 768px) { .profile-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; } }`}</style>

      <div style={{ padding: '14px 16px' }}>
        <div className="profile-grid" style={{ display: 'flex', flexDirection: 'column' }}>

          <div>
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="coin" />お金の日程</div>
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

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="palette" />アクセントカラー</div>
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

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="coin" />定期支出・固定費</div>
              <button onClick={() => navigate('/recurring')} style={{
                width: '100%', padding: '15px 16px', border: 'none', background: surface,
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                color: ink, cursor: 'pointer', textAlign: 'left',
              }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '600' }}>定期支出を管理</div>
                  <div style={{ fontSize: '11px', color: muted, marginTop: '3px' }}>固定費の追加・編集・一時停止・削除</div>
                </div>
                <span style={{ color: accent, fontSize: '18px' }}>›</span>
              </button>
            </div>

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="target" />月の目標</div>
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

          <div>
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="chart" />TOTAL STATS</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                {[
                  { label: '総取引件数', val: `${stats.totalTx}件`, color: ink },
                  { label: '累計収入', val: `¥${stats.totalIncome.toLocaleString()}`, color: dm ? '#4ade80' : '#16a34a' },
                  { label: '累計支出', val: `¥${stats.totalExpense.toLocaleString()}`, color: dm ? '#f87171' : '#dc2626' },
                  { label: '累計貯金', val: `¥${stats.totalSaving.toLocaleString()}`, color: accent },
                ].map((item, i) => (
                  <div key={item.label} style={{ padding: '14px 16px', borderBottom: i < 2 ? `1px solid ${border}` : 'none', borderRight: i % 2 === 0 ? `1px solid ${border}` : 'none' }}>
                    <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>{item.label}</div>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: item.color }}>{loading ? '...' : item.val}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="friends" />フレンド</div>
              {friends.length === 0 ? (
                <div style={{ padding: '20px', textAlign: 'center' }}>
                  <div style={{ marginBottom: '6px', display: 'flex', justifyContent: 'center' }}><SectionIcon type="friends" /></div>
                  <div style={{ fontSize: '12px', color: muted }}>フレンドがいないよ</div>
                  <button onClick={() => navigate('/friends')} style={{ marginTop: '10px', padding: '6px 16px', background: accent, border: 'none', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', color: '#fff' }}>招待する</button>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '12px', padding: '14px 16px', flexWrap: 'wrap' }}>
                    {friends.map(f => (
                      <button key={f.id} onClick={() => navigate('/friends')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: accentLight, border: `2px solid ${border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px', overflow: 'hidden' }}>
                          {f.avatar && f.avatar.startsWith('data:')
                            ? <img src={f.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : f.avatar}
                        </div>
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

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="display" />表示設定</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: `1px solid ${border}` }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>ダークモード</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: muted, marginTop: '2px' }}>
                    {darkMode ? <MoonIcon size={13} color={muted} /> : <SunIcon size={13} color={muted} />}
                    <span>{darkMode ? 'ダークモード中' : 'ライトモード中'}</span>
                  </div>
                </div>
                <Toggle value={darkMode} onChange={toggleDarkMode} />
              </div>
            </div>

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="lock" />アカウント</div>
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

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="database" />データ</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
                <div>
                  <div style={{ fontSize: '14px', color: ink }}>CSVエクスポート</div>
                  <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>全取引データをCSVで書き出す</div>
                </div>
                <button onClick={handleExportCSV} disabled={exportLoading} style={{ background: accent, border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '12px', cursor: 'pointer', color: '#fff' }}>{exportLoading ? '...' : '書き出す'}</button>
              </div>
            </div>

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="info" />アプリ情報</div>
              <div style={rowStyle}>
                <div style={{ fontSize: '14px', color: ink }}>バージョン</div>
                <div style={{ fontSize: '12px', ...MONO, color: muted }}>v{app.version}</div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
                <div style={{ fontSize: '14px', color: ink }}>制作</div>
                <div style={{ fontSize: '12px', color: muted }}>my-kakeibo · 2026</div>
              </div>
            </div>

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
