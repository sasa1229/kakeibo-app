import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { ACCENT_SWATCHES, getReadableColors, getTheme, mixColor } from '../lib/theme'
import { supabase as rawSupabase } from '../lib/supabase'
import { loadNotificationSettings } from '../lib/push'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { pendingAdvances } from '../lib/advances'
import { summarizeSubscriptions } from '../lib/recurring'
import { normalizeExtraPaydays } from '../lib/dueDates'
import { clearLocalBilling, moveLocalBilling, orderServices } from '../lib/paymentServices'
import { getUserErrorMessage } from '../lib/userError'
import { OptionList, PickerRow, SubPage } from '../components/FormPicker'
import PushSettings from '../components/PushSettings'
import EmailImportSettings from '../components/EmailImportSettings'
import Switch from '../components/Switch'
import LoginMethods from '../components/LoginMethods'
import { isDemoUser } from '../lib/demo'
import ImageCropper, { loadImageForCrop } from '../components/ImageCropper'
import HmIcn from '../components/HmIcn'
import app from '../../package.json'
import { formatBuildTime, updateToLatest } from '../lib/appUpdate'

const MONO = { fontFamily: 'monospace' }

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

// 設定の行の左に出す、白い線のアイコン
function MenuIcon({ type }) {
  const p = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }
  switch (type) {
    case 'repeat': return <svg {...p}><polyline points="17 1 21 5 17 9" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><polyline points="7 23 3 19 7 15" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></svg>
    case 'users': return <svg {...p}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
    case 'tag': return <svg {...p}><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>
    case 'card': return <svg {...p}><rect x="1" y="4" width="22" height="16" rx="2" /><line x1="1" y1="10" x2="23" y2="10" /></svg>
    case 'bell': return <svg {...p}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
    case 'moon': return <svg {...p}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
    case 'sun': return <svg {...p}><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>
    case 'download': return <svg {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
    case 'calendar': return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
    case 'mail': return <svg {...p}><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 6-10 7L2 6" /></svg>
    default: return <svg {...p}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
  }
}

export default function Profile({ session, darkMode, toggleDarkMode, setAppAccentColor }) {
  const navigate = useNavigate()
  const location = useLocation()
  const settingsSub = location.state?.settingsSub || null
  const [pendingAdvanceTotal, setPendingAdvanceTotal] = useState(0)
  const [subscriptionMonthly, setSubscriptionMonthly] = useState(0)
  const [ruleCount, setRuleCount] = useState(0)
  const [plannedCount, setPlannedCount] = useState(0)
  const [notifyOn, setNotifyOn] = useState(false)
  const [avatar, setAvatar] = useState('')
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
  const [payday, setPayday] = useState(25)
  const [emailImportToken, setEmailImportToken] = useState(null)
  const [extraPaydays, setExtraPaydays] = useState([])
  // 削除する給料日の行番号。フェードアウトさせてから実際に消す
  const [removingPaydayIndex, setRemovingPaydayIndex] = useState(null)
  function removeExtraPayday(index) {
    setRemovingPaydayIndex(index)
    setTimeout(() => {
      setExtraPaydays(list => list.filter((_, i) => i !== index))
      setRemovingPaydayIndex(null)
    }, 220)
  }
  const [paymentServices, setPaymentServices] = useState([])
  const [assets, setAssets] = useState([])
  const [cardDayInput, setCardDayInput] = useState('')
  const [cardClosingInput, setCardClosingInput] = useState('')
  const [cardAssetId, setCardAssetId] = useState('')
  const [cardSaving, setCardSaving] = useState(false)
  const isOnline = useOnlineStatus()
  const [cardError, setCardError] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [scheduleSaving, setScheduleSaving] = useState(false)
  const [scheduleMessage, setScheduleMessage] = useState('')
  const [accentSaving, setAccentSaving] = useState(false)
  const [accentMessage, setAccentMessage] = useState('')
  const [showCreditInfo, setShowCreditInfo] = useState(true)
  const [accentColor, setAccentColor] = useState('rose')
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [showCropEditor, setShowCropEditor] = useState(false)
  const [cropImageSrc, setCropImageSrc] = useState('')
  const [cropInitialScale, setCropInitialScale] = useState(1)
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
  const isDemo = isDemoUser(user)
  // 「最新にする」ボタンの状態（idle / checking / latest / updated / offline / error）
  const [updateState, setUpdateState] = useState('idle')
  async function checkUpdate() {
    setUpdateState('checking')
    let result = 'error'
    try { result = await updateToLatest() } catch { /* 下で「確かめられませんでした」を出す */ }
    setUpdateState(result)
    if (result === 'updated') {
      // 「最新にしました」を少し見せてから、今の画面のまま読み込み直す
      setTimeout(() => window.location.reload(), 1200)
      return
    }
    // 結果を3秒見せたら、また押せる「最新にする」に戻す
    setTimeout(() => setUpdateState('idle'), 3000)
  }
  // 立替を使うかどうか（オフだと追加画面に「その他」が出ない）
  const [advanceFeatureOn, setAdvanceFeatureOn] = useState(() => {
    if (isDemo) return true
    try { return localStorage.getItem('advanceFeatureOn') === '1' } catch { return false }
  })
  function changeAdvanceFeature(on) {
    setAdvanceFeatureOn(on)
    try { localStorage.setItem('advanceFeatureOn', on ? '1' : '0') } catch { /* 保存できなくても表示は切り替える */ }
  }

  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink2 = dm ? '#a0a8b8' : '#4a4540'

  useEffect(() => { fetchAll(); fetchMenuValues() }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [settingsSub])

  async function fetchCards() {
    const [{ data: services }, { data: assetData }] = await Promise.all([
      rawSupabase.from('payment_services').select('*').eq('user_id', user.id).order('sort_order').order('created_at'),
      rawSupabase.from('assets').select('id, name, balance, type').eq('user_id', user.id).order('sort_order').order('created_at'),
    ])
    await moveLocalBilling(rawSupabase, services || [], assetData || [])
    setPaymentServices(orderServices(services))
    setAssets(assetData || [])
  }

  function openCard(service) {
    setCardDayInput(service.billing_day ?? '')
    setCardClosingInput(service.closing_day ?? '')
    setCardAssetId(service.billing_asset_id || '')
    setCardError('')
    navigate('/profile', { state: { settingsSub: 'card', settingsCardId: service.id } })
  }

  async function saveCard(service) {
    const raw = String(cardDayInput).trim()
    const day = raw === '' ? null : Number(raw)
    if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 31)) {
      setCardError('引き落とし日は1〜31で入力してください')
      return
    }
    const rawClosing = String(cardClosingInput).trim()
    const closing = rawClosing === '' ? null : Number(rawClosing)
    if (closing !== null && !(Number.isInteger(closing) && closing >= 1 && closing <= 31)) {
      setCardError('締め日は1〜31で入力してください')
      return
    }
    if (!isOnline) {
      setCardError('オフラインのため保存できません。通信できる状態になってから、もう一度お試しください。')
      return
    }
    setCardSaving(true)
    const { error } = await rawSupabase.from('payment_services')
      .update({ billing_day: day, closing_day: closing, billing_asset_id: cardAssetId || null })
      .eq('id', service.id).eq('user_id', user.id)
    if (error) {
      setCardSaving(false)
      setCardError(getUserErrorMessage(error, '保存に失敗しました'))
      return
    }
    clearLocalBilling(service.id)
    // カテゴリ管理と同じく、未払いの明細の引き落とし先もそろえる
    if (cardAssetId) {
      await rawSupabase.from('transactions').update({ asset_id: cardAssetId })
        .eq('user_id', user.id).eq('credit_card', service.name).neq('is_paid', true)
    }
    setCardSaving(false)
    await fetchCards()
    navigate(-1)
  }

  // メニューの行に出す「立替の残り」「通知のオン／オフ」
  async function fetchMenuValues() {
    fetchCards()
    const [{ data: advanceTx }, { data: receipts }] = await Promise.all([
      rawSupabase.from('transactions').select('id, date, advance_amount').eq('user_id', user.id).gt('advance_amount', 0),
      rawSupabase.from('advance_receipts').select('transaction_id, amount').eq('user_id', user.id),
    ])
    setPendingAdvanceTotal(pendingAdvances(advanceTx || [], receipts || []).total)
    const [{ data: schedules }, { count: rules }, { count: planned }] = await Promise.all([
      rawSupabase.from('recurring_schedules').select('amount, payment_months, is_active').eq('user_id', user.id),
      rawSupabase.from('categorization_rules').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
      rawSupabase.from('planned_payments').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_done', false),
    ])
    setSubscriptionMonthly(summarizeSubscriptions(schedules || []).monthly)
    setRuleCount(rules || 0)
    setPlannedCount(planned || 0)
    try {
      const settings = await loadNotificationSettings(user.id)
      setNotifyOn(settings.enabled && typeof Notification !== 'undefined' && Notification.permission === 'granted')
    } catch { /* 読めないときはオフと表示する */ }
  }

  async function fetchAll() {
    const { data: profileData } = await supabase.from('profiles').select('*').eq('id', user.id).single()
    if (profileData) {
      if (profileData.avatar_emoji) setAvatar(profileData.avatar_emoji)
      if (profileData.display_name) setDisplayName(profileData.display_name)
      if (profileData.payday) setPayday(profileData.payday)
      if (Array.isArray(profileData.extra_paydays)) setExtraPaydays(profileData.extra_paydays)
      if (profileData.job_title) setJobTitle(profileData.job_title)
      if (profileData.company) setCompany(profileData.company)
      if (profileData.show_credit_info !== undefined) setShowCreditInfo(profileData.show_credit_info !== false)
      if (profileData.accent_color) setAccentColor(profileData.accent_color)
      setEmailImportToken(profileData.email_import_token || null)
    }
  }

  async function saveSchedule() {
    setScheduleSaving(true)
    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      payday: parseInt(payday) || 25,
      extra_paydays: normalizeExtraPaydays(extraPaydays),
      show_credit_info: showCreditInfo,
    }, { onConflict: 'id' })
    if (!error) setExtraPaydays(normalizeExtraPaydays(extraPaydays))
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
    if (newPassword.length < 8) { setPwMessage('8文字以上で入力してください'); setPwMessageType('error'); return }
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
      const typeLabel = { income: '収入', expense: '支出', saving: '貯金', credit: 'クレカ', deferred: '後払い', payment: 'クレカ支払い', transfer_out: '振替出', transfer_in: '振替入', adjustment: '残高調整' }
      const headers = ['日付', '種別', 'カテゴリ', 'メモ', '金額（円）', 'クレカ名', '請求月', '定期']
      const csvRows = data.map(t => [
        t.date, typeLabel[t.type] || t.type, t.category || '',
        t.memo || '', (t.type === 'income' || t.type === 'adjustment') ? t.amount : -t.amount,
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

  async function handleFileSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    const { src, initialScale } = await loadImageForCrop(file)
    setCropImageSrc(src)
    setCropInitialScale(initialScale)
    setShowAvatarPicker(false)
    setShowCropEditor(true)
  }

  async function handleCropSave(dataUrl) {
    await supabase.from('profiles').update({ avatar_emoji: dataUrl }).eq('id', user.id)
    setAvatar(dataUrl)
    setShowCropEditor(false)
    setCropImageSrc('')
  }

  function SectionIcon({ type }) {
    const p = { width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', style: { display: 'block', flexShrink: 0 } }
    switch (type) {
      case 'coin': return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5C10.1 8.6 11 8 12 8a2.5 2.5 0 0 1 0 5c-1.4 0-2.5 1.1-2.5 2.5a2.5 2.5 0 0 0 5 0"/></svg>
      case 'palette': return <svg {...p}><circle cx="12" cy="12" r="10"/><circle cx="8.5" cy="14" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14" r="1.2" fill="currentColor" stroke="none"/></svg>
      case 'target': return <svg {...p}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>
      case 'chart': return <svg {...p}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>
      case 'display': return <svg {...p}><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
      case 'lock': return <svg {...p}><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      case 'database': return <svg {...p}><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
      case 'card': return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
      case 'info': return <svg {...p}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8" strokeWidth="2.2"/></svg>
      default: return null
    }
  }

  const inputStyle = { width: '100%', height: '44px', padding: '0 14px', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', background: inputBg, outline: 'none', color: ink }
  const numInputStyle = { ...inputStyle, textAlign: 'right', WebkitAppearance: 'none', MozAppearance: 'textfield' }
  const fieldStyle = { display: 'flex', flexDirection: 'column', gap: '6px' }
  const unitInputWrapStyle = { display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: '8px' }
  const unitStyle = { fontSize: '15px', color: ink2, minWidth: '20px' }
  const sectionStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '12px' }
  const rowStyle = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: `1px solid ${border}` }
  const sectionHeaderStyle = { padding: '10px 16px', borderBottom: `1px solid ${border}`, background: accentLight, fontSize: '15px', fontWeight: '700', color: mixColor(accent, ink, 0.35), display: 'flex', alignItems: 'center', gap: '6px' }

  const Toggle = ({ value, onChange }) => (
    <button className="switch" aria-pressed={value} onClick={onChange} style={{ width: '48px', height: '26px', borderRadius: '12px', background: value ? accent : border, border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0 }}>
      <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: value ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
    </button>
  )

  const SaveBtn = ({ onSave, saving, message }) => {
    const ok = message && !message.includes('失敗')
    const err = message && message.includes('失敗')
    const btnBg = ok ? '#15803d' : err ? '#b42318' : accent
    const label = saving ? '保存中...' : ok ? '✓ 保存しました' : err ? '✗ 失敗しました' : '保存する'
    return (
      <div style={{ padding: '14px 16px' }}>
        <button onClick={onSave} disabled={saving || !!message} style={{ width: '100%', padding: '12px', background: btnBg, color: '#fff', border: 'none', borderRadius: '12px', fontSize: '15px', cursor: saving || message ? 'default' : 'pointer', transition: 'background 0.25s ease', fontWeight: '700' }}>
          {label}
        </button>
      </div>
    )
  }

  const isSideNav = navStyle === 'side'
  const subPageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const openSettings = kind => navigate('/profile', { state: { settingsSub: kind } })
  const closeSettings = () => navigate(-1)
  const cardAssetName = id => assets.find(asset => asset.id === id)?.name
  const editingCard = paymentServices.find(service => service.id === location.state?.settingsCardId)
  // ホームなどから設定画面を直接開いたときも、入力欄に今の設定を入れる
  useEffect(() => {
    if (settingsSub !== 'card' || !editingCard) return
    setCardDayInput(editingCard.billing_day ?? '')
    setCardClosingInput(editingCard.closing_day ?? '')
    setCardAssetId(editingCard.billing_asset_id || '')
    setCardError('')
  }, [settingsSub, editingCard?.id])
  const updateExtra = (index, patch) => setExtraPaydays(list => list.map((extra, i) => (i === index ? { ...extra, ...patch } : extra)))
  const avatarIsImage = avatar && avatar.startsWith('data:')

  return (
    <div style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFileSelect} />

      {/* 絵文字ピッカー */}
      {showAvatarPicker && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', overflowY: 'auto', padding: 'calc(env(safe-area-inset-top, 0px) + 16px) 16px 16px' }}>
          <div className="modal-in" style={{ background: bg, borderRadius: '16px', width: '100%', maxWidth: '400px', padding: '20px 16px 24px', margin: 'auto 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>アイコンを選ぶ</div>
              <button onClick={() => setShowAvatarPicker(false)} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: muted }}>×</button>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              style={{ width: '100%', padding: '10px', marginBottom: '12px', background: accentLight, border: `1px dashed ${accent}`, borderRadius: '12px', color: accent, fontSize: '15px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              写真をアップロード
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '8px' }}>
              {AVATAR_EMOJIS.map(emoji => (
                <button key={emoji} onClick={() => handleAvatarSelect(emoji)} style={{ background: avatar === emoji ? accent : surface, border: `1px solid ${border}`, borderRadius: '8px', fontSize: '18px', padding: '8px 4px', cursor: 'pointer' }}>
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 画像クロップエディタ */}
      {showCropEditor && cropImageSrc && (
        <ImageCropper src={cropImageSrc} initialScale={cropInitialScale} accent={accent}
          onCancel={() => { setShowCropEditor(false); setCropImageSrc('') }} onSave={handleCropSave} />
      )}

      {!settingsSub && <>
      {/* プロフィール：アイコン・名前・ログイン方法を1行に */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '12px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button type="button" className="compact" aria-label="アイコンを変える" onClick={() => setShowAvatarPicker(true)} style={{ position: 'relative', width: '52px', height: '52px', minHeight: '52px', borderRadius: '50%', padding: 0, flexShrink: 0, background: surface, border: `2px solid ${border}`, fontSize: '26px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {avatarIsImage
              ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
              : avatar || <HmIcn type="person" size={24} color={accent} />}
            <span style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '20px', height: '20px', borderRadius: '50%', background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `2px solid ${surface}` }}>
              <PencilIcon size={10} color="#fff" />
            </span>
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            {nameEditing ? (
              <div style={{ display: 'flex', gap: '6px' }}>
                <input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="名前" style={{ flex: 1, minWidth: 0, padding: '6px 10px', background: surface, border: `1px solid ${border}`, borderRadius: '8px', color: ink }} />
                <button className="compact" onClick={handleNameSave} disabled={nameSaving} style={{ padding: '4px 12px', background: accent, border: 'none', borderRadius: '8px', color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>{nameSaving ? '...' : '保存'}</button>
                <button className="compact" aria-label="やめる" onClick={() => setNameEditing(false)} style={{ padding: '4px 8px', background: 'none', border: 'none', color: muted, fontSize: '18px', cursor: 'pointer' }}>×</button>
              </div>
            ) : (
              <button type="button" className="compact" onClick={() => setNameEditing(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: ink, maxWidth: '100%' }}>
                <span style={{ fontSize: '18px', fontWeight: '800', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName || user.user_metadata?.user_name || user.user_metadata?.name || 'ユーザー'}</span>
                <PencilIcon size={13} color={muted} />
              </button>
            )}
            <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{isDemo ? 'デモ用アカウント' : ({ github: 'GitHubでログイン中', google: 'Googleでログイン中' }[user.app_metadata?.provider] || 'メールでログイン中')}</div>
          </div>
        </div>
      </div>

      {/* メニュー：グループごとに1枚のカード。左に色付きのアイコン、右に今の状態 */}
      <div style={{ padding: '14px 16px' }}>
        {[
          {
            title: 'お金の管理',
            rows: [
              { icon: 'repeat', color: '#8b5cf6', label: 'サブスク・固定費', value: subscriptionMonthly > 0 ? `月 ¥${subscriptionMonthly.toLocaleString()}` : '', onClick: () => navigate('/recurring') },
              { icon: 'calendar', color: '#0ea5e9', label: '今後の支払い予定', value: plannedCount > 0 ? `${plannedCount}件` : '', onClick: () => navigate('/planned-payments') },
              { icon: 'users', color: '#f59e0b', label: '立替を使う', toggle: { on: advanceFeatureOn, onChange: changeAdvanceFeature } },
              { icon: 'users', color: '#f59e0b', label: '立替', value: pendingAdvanceTotal > 0 ? `¥${pendingAdvanceTotal.toLocaleString()}` : '', onClick: () => navigate('/advances') },
              { icon: 'tag', color: '#10b981', label: '自動分類ルール', value: ruleCount > 0 ? `${ruleCount}件` : '', onClick: () => navigate('/rules') },
              { icon: 'mail', color: '#0ea5e9', label: 'メールからの自動取り込み', value: emailImportToken ? '発行済み' : '', onClick: () => openSettings('emailImport') },
            ],
          },
          {
            title: 'アプリの設定',
            rows: [
              { icon: 'card', color: '#3b82f6', label: '給料日・カード', value: [payday, ...extraPaydays.map(extra => extra.day)].map(day => `${day}日`).join('・'), onClick: () => openSettings('payday') },
              { icon: 'bell', color: '#ef4444', label: 'スマホ通知', value: notifyOn ? 'オン' : 'オフ', onClick: () => openSettings('push') },
              { icon: darkMode ? 'moon' : 'sun', color: '#6366f1', label: '見た目', value: darkMode ? 'ダーク' : 'ライト', onClick: () => openSettings('look') },
            ],
          },
          {
            title: 'その他',
            rows: [
              { icon: 'download', color: '#14b8a6', label: 'データ（CSV）', value: '', onClick: () => openSettings('data') },
              { icon: 'user', color: '#64748b', label: 'アカウント・アプリ情報', value: '', onClick: () => openSettings('account') },
            ],
          },
        ].map(group => (
          <div key={group.title} style={{ marginBottom: '18px' }}>
            <div style={{ fontSize: '13px', fontWeight: '700', color: muted, margin: '0 4px 6px' }}>{group.title}</div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden' }}>
              {group.rows.map((row, index) => row.toggle ? (
                <div key={row.label} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                  <span aria-hidden="true" style={{ width: '32px', height: '32px', borderRadius: '9px', background: row.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <MenuIcon type={row.icon} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: '15px', color: ink }}>{row.label}</span>
                  <Switch on={row.toggle.on} onChange={row.toggle.onChange} label={row.label} accent={accent} border={border} disabled={isDemo} />
                </div>
              ) : (
                <button key={row.label} type="button" onClick={row.onClick} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 14px', border: 'none', borderTop: index > 0 ? `1px solid ${border}` : 'none', background: 'transparent', color: ink, cursor: 'pointer', textAlign: 'left' }}>
                  <span aria-hidden="true" style={{ width: '32px', height: '32px', borderRadius: '9px', background: row.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <MenuIcon type={row.icon} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: '15px' }}>{row.label}</span>
                  {row.value && <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{row.value}</span>}
                  <span aria-hidden="true" style={{ fontSize: '18px', color: muted, flexShrink: 0 }}>›</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      </>}

      {settingsSub === 'payday' && (
        <SubPage title="給料日・カード" onBack={closeSettings} colors={subPageColors}>
          <div className="card-in" style={sectionStyle}>
            <div style={sectionHeaderStyle}><SectionIcon type="coin" />給料日</div>
            <div className="rise-stagger" style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '15px', color: ink }}>メインの給料日</div>
                  <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>予算の期間の基準になります</div>
                </div>
                <div style={{ ...unitInputWrapStyle, width: '96px', flexShrink: 0 }}>
                  <input type="text" inputMode="numeric" aria-label="メインの給料日" value={payday} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); if (val === '') { setPayday(''); return } const num = parseInt(val); if (num >= 1 && num <= 31) setPayday(num) }} onBlur={() => { if (!payday || payday < 1) setPayday(25) }} style={numInputStyle} />
                  <span style={unitStyle}>日</span>
                </div>
              </div>
              {extraPaydays.length > 0 && <div style={{ fontSize: '13px', fontWeight: '700', color: muted, margin: '2px 0 8px' }}>追加の給料日</div>}
              {extraPaydays.map((extra, index) => (
                <div key={index} className={removingPaydayIndex === index ? 'payment-complete' : undefined} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <input aria-label="給料日の名前" value={extra.name} onChange={e => updateExtra(index, { name: e.target.value })} maxLength={20} placeholder="名前（例：バイト）" style={{ ...inputStyle, flex: 1, minWidth: 0, boxSizing: 'border-box', fontSize: '15px' }} />
                  <div style={{ ...unitInputWrapStyle, width: '96px', flexShrink: 0 }}>
                    <input type="text" inputMode="numeric" aria-label="給料日" value={extra.day} onChange={e => { const val = e.target.value.replace(/[^0-9]/g, ''); if (val === '') { updateExtra(index, { day: '' }); return } const num = parseInt(val); if (num >= 1 && num <= 31) updateExtra(index, { day: num }) }} style={numInputStyle} />
                    <span style={unitStyle}>日</span>
                  </div>
                  <button aria-label="この給料日を削除" onClick={() => removeExtraPayday(index)} style={{ flexShrink: 0, width: '36px', height: '44px', border: 'none', background: 'none', color: danger, fontSize: '18px', cursor: 'pointer' }}>×</button>
                </div>
              ))}
              <button onClick={() => setExtraPaydays(list => [...list, { name: '', day: 25 }])} style={{ width: '100%', padding: '11px', background: 'none', border: `1px dashed ${accent}`, borderRadius: '12px', color: accent, fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>＋ 給料日を追加</button>
              <div style={{ fontSize: '13px', color: muted, marginTop: '8px', lineHeight: 1.6 }}>「給料日まで」は一番近い日で数えます</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: muted, margin: '18px 0 8px', paddingTop: '14px', borderTop: `1px solid ${border}` }}>クレジットカード</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '15px', color: ink }}>クレジットカードを使う</div>
                  <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>OFFでホームに出さない</div>
                </div>
                <Toggle value={showCreditInfo} onChange={() => setShowCreditInfo(v => !v)} />
              </div>
            </div>
            <SaveBtn onSave={saveSchedule} saving={scheduleSaving} message={scheduleMessage} />
          </div>

          <div style={{ fontSize: '15px', fontWeight: '700', color: muted, margin: '16px 2px 8px' }}>カードの引き落とし日</div>
          {paymentServices.length === 0 ? (
            <div style={{ fontSize: '15px', color: muted, padding: '16px', textAlign: 'center' }}>カードはまだありません（カテゴリ管理から追加）</div>
          ) : <div className="rise-stagger">{paymentServices.map(service => (
            <PickerRow key={service.id} label={service.name}
              value={[service.closing_day ? `${service.closing_day === 31 ? '月末' : `${service.closing_day}日`}締め` : '', service.billing_day ? `毎月${service.billing_day}日` : '', cardAssetName(service.billing_asset_id)].filter(Boolean).join(' · ')}
              placeholder="未設定" onClick={() => openCard(service)} colors={subPageColors} />
          ))}</div>}
        </SubPage>
      )}
      {settingsSub === 'card' && editingCard && (
        <SubPage title={editingCard.name} onBack={closeSettings} colors={subPageColors}>
          <div className="card-in" style={sectionStyle}>
            <div style={sectionHeaderStyle}><SectionIcon type="card" />引き落とし日</div>
            <div style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '15px', color: ink }}>毎月の引き落とし日</div>
                  <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>空欄なら通知なし・31日は月末</div>
                </div>
                <div style={{ ...unitInputWrapStyle, width: '96px', flexShrink: 0 }}>
                  <input type="text" inputMode="numeric" aria-label="引き落とし日" value={cardDayInput} onChange={e => setCardDayInput(e.target.value.replace(/[^0-9]/g, ''))} placeholder="未設定" style={numInputStyle} />
                  <span style={unitStyle}>日</span>
                </div>
              </div>
            </div>
          </div>

          <div className="card-in" style={sectionStyle}>
            <div style={sectionHeaderStyle}><SectionIcon type="card" />締め日</div>
            <div style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '15px', color: ink }}>毎月の締め日</div>
                  <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>入れると請求月を自動で決めます。空欄なら「利用月の翌月」・31日は月末</div>
                </div>
                <div style={{ ...unitInputWrapStyle, width: '96px', flexShrink: 0 }}>
                  <input type="text" inputMode="numeric" aria-label="締め日" value={cardClosingInput} onChange={e => setCardClosingInput(e.target.value.replace(/[^0-9]/g, ''))} placeholder="未設定" style={numInputStyle} />
                  <span style={unitStyle}>日</span>
                </div>
              </div>
            </div>
          </div>

          <div className="card-in" style={sectionStyle}>
            <div style={sectionHeaderStyle}><SectionIcon type="coin" />引き落とし口座</div>
            <div className="rise-stagger" style={{ padding: '14px 16px' }}>
              <OptionList value={cardAssetId} onSelect={setCardAssetId} colors={subPageColors}
                options={[{ key: '', label: '未設定' }, ...assets.filter(asset => asset.type !== 'credit').map(asset => ({ key: asset.id, label: asset.name, sub: `¥${(Number(asset.balance) || 0).toLocaleString()}` }))]} />
            </div>
          </div>

          {cardError && <div className="card-in" style={{ fontSize: '15px', color: danger, margin: '0 2px 10px' }}>{cardError}</div>}
          <button onClick={() => saveCard(editingCard)} disabled={cardSaving} style={{ width: '100%', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: cardSaving ? 'default' : 'pointer', opacity: cardSaving ? 0.6 : 1 }}>{cardSaving ? '保存中...' : '保存する'}</button>
        </SubPage>
      )}
      {settingsSub === 'push' && (
        <SubPage title="スマホ通知" onBack={closeSettings} colors={subPageColors}>
            {isDemo ? (
              <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7, padding: '8px 4px' }}>デモでは通知は使えません</div>
            ) : <PushSettings
              userId={user.id}
              colors={{ accent, accentLight, border, ink, muted, inputBg }}
              sectionStyle={sectionStyle}
              sectionHeaderStyle={sectionHeaderStyle}
            />}

        </SubPage>
      )}
      {settingsSub === 'emailImport' && (
        <SubPage title="メールからの自動取り込み" onBack={closeSettings} colors={subPageColors}>
            {isDemo ? (
              <div style={{ fontSize: '15px', color: muted, lineHeight: 1.7, padding: '8px 4px' }}>デモでは使えません</div>
            ) : <EmailImportSettings
              userId={user.id}
              token={emailImportToken}
              onTokenChange={setEmailImportToken}
              colors={{ accent, accentLight, border, ink, muted }}
              sectionStyle={sectionStyle}
              sectionHeaderStyle={sectionHeaderStyle}
            />}
        </SubPage>
      )}
      {settingsSub === 'look' && (
        <SubPage title="見た目" onBack={closeSettings} colors={subPageColors}>
            <div className="card-in" style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="palette" />アクセントカラー</div>
              <div className="rise-stagger" style={{ padding: '18px 16px' }}>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {ACCENT_SWATCHES.map(c => (
                    <button key={c.key} className={accentColor === c.key ? 'swatch swatch-select' : 'swatch'} aria-pressed={accentColor === c.key} onClick={() => setAccentColor(c.key)} title={c.label} style={{ width: '44px', height: '44px', borderRadius: '50%', background: c.color, border: accentColor === c.key ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer', boxShadow: accentColor === c.key ? `0 0 0 2px ${c.color}55` : 'none', transition: 'all 0.15s' }} />
                  ))}
                </div>
              </div>
              <SaveBtn onSave={saveAccent} saving={accentSaving} message={accentMessage} />
            </div>

            <div className="card-in" style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="display" />表示設定</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: `1px solid ${border}` }}>
                <div>
                  <div style={{ fontSize: '15px', color: ink }}>ダークモード</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '15px', color: muted, marginTop: '2px' }}>
                    {darkMode ? <MoonIcon size={13} color={muted} /> : <SunIcon size={13} color={muted} />}
                    <span>{darkMode ? 'ダークモード中' : 'ライトモード中'}</span>
                  </div>
                </div>
                <Toggle value={darkMode} onChange={toggleDarkMode} />
              </div>
            </div>

        </SubPage>
      )}
      {settingsSub === 'data' && (
        <SubPage title="データ（CSV）" onBack={closeSettings} colors={subPageColors}>
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="database" />データ</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
                <div>
                  <div style={{ fontSize: '15px', color: ink }}>CSVエクスポート</div>
                  <div style={{ fontSize: '15px', color: muted, marginTop: '2px' }}>全部の明細を書き出す</div>
                </div>
                <button onClick={handleExportCSV} disabled={exportLoading} style={{ background: accent, border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '15px', fontWeight: '700', cursor: 'pointer', color: '#fff' }}>{exportLoading ? '...' : '書き出す'}</button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderTop: `1px solid ${border}` }}>
                <div>
                  <div style={{ fontSize: '15px', color: ink }}>CSVインポート</div>
                  <div style={{ fontSize: '15px', color: muted, marginTop: '2px' }}>他のアプリから取り込む</div>
                </div>
                <button onClick={() => navigate('/import')} style={{ background: accent, border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '15px', fontWeight: '700', cursor: 'pointer', color: '#fff' }}>取り込む</button>
              </div>
            </div>

        </SubPage>
      )}
      {settingsSub === 'account' && (
        <SubPage title="アカウント・アプリ情報" onBack={closeSettings} colors={subPageColors}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
          <div style={{ background: surface, borderRadius: '16px', padding: '10px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>登録日</div>
            <div style={{ fontSize: '15px', color: ink, fontWeight: '500' }}>{createdAt ? format(createdAt, 'yyyy年M月d日', { locale: ja }) : '-'}</div>
          </div>
          <div style={{ background: surface, borderRadius: '16px', padding: '10px 14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>使用期間</div>
            <div style={{ fontSize: '15px', color: accent, fontWeight: '700' }}>{daysSince === 0 ? '今日から！' : `${daysSince}日目`}</div>
          </div>
        </div>
            {!isDemo && (
              <div style={sectionStyle}>
                <div style={sectionHeaderStyle}><SectionIcon type="lock" />ログイン方法</div>
                <LoginMethods colors={subPageColors} rowStyle={rowStyle} />
              </div>
            )}
            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="lock" />アカウント</div>
              <div style={rowStyle}>
                <div>
                  <div style={{ fontSize: '15px', color: muted, marginBottom: '2px' }}>メールアドレス</div>
                  <div style={{ fontSize: '15px', color: ink }}>{isDemo ? '（デモ用のため表示しません）' : user.email}</div>
                </div>
                <div style={{ fontSize: '13px', color: muted, background: surface2, padding: '3px 8px', borderRadius: '4px' }}>変更不可</div>
              </div>
              {!isGitHub && !isDemo && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: showPwForm ? `1px solid ${border}` : 'none' }}>
                    <div style={{ fontSize: '15px', color: ink }}>パスワード変更</div>
                    <button onClick={() => setShowPwForm(!showPwForm)} style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '5px 12px', fontSize: '15px', cursor: 'pointer', color: ink2 }}>{showPwForm ? 'キャンセル' : '変更する'}</button>
                  </div>
                  {showPwForm && (
                    <div style={{ padding: '14px 16px' }}>
                      <div style={{ marginBottom: '8px' }}>
                        <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>新しいパスワード（8文字以上）</div>
                        <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="新しいパスワード" style={inputStyle} />
                      </div>
                      <div style={{ marginBottom: '10px' }}>
                        <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>確認</div>
                        <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="もう一度入力" style={inputStyle} />
                      </div>
                      {pwMessage && <div style={{ fontSize: '15px', padding: '7px 10px', borderRadius: '8px', marginBottom: '8px', background: pwMessageType === 'success' ? accentLight : '#fdf5f3', color: pwMessageType === 'success' ? accent : '#b42318' }}>{pwMessage}</div>}
                      <button onClick={handlePasswordChange} disabled={pwLoading} style={{ width: '100%', padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '12px', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>{pwLoading ? '変更中...' : 'パスワードを変更する'}</button>
                    </div>
                  )}
                </div>
              )}
              {isGitHub && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
                  <div style={{ fontSize: '15px', color: muted }}>パスワード</div>
                  <div style={{ fontSize: '13px', color: muted, background: surface2, padding: '3px 8px', borderRadius: '4px' }}>GitHub管理</div>
                </div>
              )}
            </div>

            <div style={sectionStyle}>
              <div style={sectionHeaderStyle}><SectionIcon type="info" />アプリ情報</div>
              <div style={rowStyle}>
                <div style={{ fontSize: '15px', color: ink }}>バージョン</div>
                <div style={{ fontSize: '15px', ...MONO, color: muted }}>v{app.version}</div>
              </div>
              <div style={{ padding: '13px 16px', borderBottom: `1px solid ${border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                  <div style={{ fontSize: '15px', color: ink }}>最終アップデート</div>
                  <div style={{ fontSize: '15px', color: muted }}>{formatBuildTime(import.meta.env.VITE_BUILD_TIME) || '—'}</div>
                </div>
                <button onClick={checkUpdate} disabled={updateState === 'checking' || updateState === 'updated'} style={{ width: '100%', marginTop: '10px', padding: '11px', borderRadius: '12px', border: `1px solid ${accent}`, background: surface, color: accent, fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
                  {{ checking: '確かめています...', updated: '最新にしました ✓', latest: '最新の状態です ✓', offline: '現在オフラインなのでできません', error: '確かめられませんでした。もう一度お試しください' }[updateState] || '最新にする'}
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px' }}>
                <div style={{ fontSize: '15px', color: ink }}>制作</div>
                <div style={{ fontSize: '15px', color: muted }}>my-kakeibo · 2026</div>
              </div>
            </div>

            {!showLogoutConfirm ? (
              <button onClick={() => setShowLogoutConfirm(true)} style={{ width: '100%', padding: '13px', background: surface, border: '1px solid #f5c4b3', borderRadius: '12px', fontSize: '15px', cursor: 'pointer', color: danger, fontWeight: '700', marginBottom: '12px' }}>ログアウト</button>
            ) : (
              <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '12px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '15px', color: '#b42318', marginBottom: '12px', textAlign: 'center', fontWeight: '700' }}>本当にログアウトしますか？</div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={handleLogout} style={{ flex: 1, padding: '10px', background: '#b42318', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' }}>ログアウト</button>
                  <button onClick={() => setShowLogoutConfirm(false)} style={{ flex: 1, padding: '10px', background: surface2, color: muted, border: 'none', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' }}>キャンセル</button>
                </div>
              </div>
            )}
        </SubPage>
      )}
    </div>
  )
}
