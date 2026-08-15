import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addMonths, subDays } from 'date-fns'
import CategoryManager from '../components/CategoryManager'
import { CatIcon } from '../lib/catIcons'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import ActionNotice from '../components/ActionNotice'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineWriteError } from '../lib/offlinePolicy'

const TABS = [
  { key: 'normal',    label: '収支・貯金', icn: 'wallet' },
  { key: 'deferred',  label: 'クレカ',     icn: 'card'   },
  { key: 'transfer',  label: '振替',   icn: 'swap'   },
]

function AddIcn({ type, size = 16, color = 'currentColor' }) {
  const p = { width: size, height: size, fill: 'none', stroke: color, strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', display: 'block', flexShrink: 0 }
  switch (type) {
    case 'wallet':  return <svg {...p}><path d="M20 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="16" cy="14" r="1" fill={color}/></svg>
    case 'card':    return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></svg>
    case 'repeat':  return <svg {...p}><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
    case 'swap':    return <svg {...p}><polyline points="17 4 21 4 21 8"/><line x1="3" y1="12" x2="21" y2="4"/><polyline points="3 20 7 20 7 16"/><line x1="21" y1="12" x2="3" y2="20"/></svg>
    case 'piggy':   return <svg {...p}><path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8.5 3.3 1.3 4.5-.2.5-.4 1-.4 1.5a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3c0-.5-.2-1-.4-1.5C18.5 15.3 19 14 19 12"/><path d="M18 5a4 4 0 0 1 0 4"/><circle cx="9" cy="11" r="1" fill={color}/><line x1="17" y1="11" x2="19" y2="11"/></svg>
    case 'home':    return <svg {...p}><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
    case 'list':    return <svg {...p}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6" strokeWidth="3"/><line x1="3" y1="12" x2="3.01" y2="12" strokeWidth="3"/><line x1="3" y1="18" x2="3.01" y2="18" strokeWidth="3"/></svg>
    case 'camera':  return <svg {...p}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
    case 'gear':    return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
    case 'calendar':return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    case 'box':     return <svg {...p}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
    case 'keypad':  return <svg {...p}><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="9.5" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="9.5" width="5" height="5" rx="1"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><rect x="16" y="9.5" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/><rect x="9.5" y="16" width="5" height="5" rx="1"/><rect x="16" y="16" width="5" height="5" rx="1"/></svg>
    case 'arrow-down': return <svg {...p}><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>
    case 'bank':    return <svg {...p}><line x1="3" y1="21" x2="21" y2="21"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="5" y1="10" x2="5" y2="21"/><line x1="8" y1="10" x2="8" y2="21"/><line x1="11" y1="10" x2="11" y2="21"/><line x1="13" y1="10" x2="13" y2="21"/><line x1="16" y1="10" x2="16" y2="21"/><line x1="19" y1="10" x2="19" y2="21"/><polygon points="12,3 3,10 21,10" strokeLinejoin="round"/></svg>
    case 'check':   return <svg {...p}><polyline points="20 6 9 17 4 12"/></svg>
    default:        return <svg {...p}><circle cx="12" cy="12" r="4"/></svg>
  }
}

export default function Add({ session, darkMode, accentColor = 'rose', initialDate }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedSavingGoalId = searchParams.get('savingGoal') || ''
  const amountInputRef = useRef(null)
  const baseDate = (() => {
    if (!initialDate) return new Date()
    if (initialDate.length === 10) return new Date(initialDate)
    return new Date()
  })()

  const [tab, setTab] = useState('normal')
  const [type, setType] = useState(() => {
    const quickType = sessionStorage.getItem('quickAddType')
    if (quickType) sessionStorage.removeItem('quickAddType')
    return quickType || localStorage.getItem('addLastType') || 'expense'
  })
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(format(baseDate, 'yyyy-MM-dd'))
  const [category, setCategory] = useState('')
  const [memo, setMemo] = useState('')
  const [cardName, setCardName] = useState('')
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [deferredBillingAssetId, setDeferredBillingAssetId] = useState('')
  const [billingMonth, setBillingMonth] = useState(format(addMonths(baseDate, 1), 'yyyy-MM'))
  const [recurringName, setRecurringName] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringCategory, setRecurringCategory] = useState('')
  const [recurringMonths, setRecurringMonths] = useState('custom')
  const [recurringMonthsCustom, setRecurringMonthsCustom] = useState('1')
  const [recurringDay, setRecurringDay] = useState(1)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [afterSave, setAfterSave] = useState(() => localStorage.getItem('addAfterSave') || 'home')
  const [showNumpad, setShowNumpad] = useState(false)
  const [dateMode, setDateMode] = useState('today')
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [categories, setCategories] = useState([])
  const [showCatManager, setShowCatManager] = useState(false)
  const [catManagerKey, setCatManagerKey] = useState(0)
  const [transferFrom, setTransferFrom] = useState('')
  const [transferTo, setTransferTo] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferMemo, setTransferMemo] = useState('')
  const [recurringPaymentType, setRecurringPaymentType] = useState('')
  const [recurringAssetId, setRecurringAssetId] = useState('')
  const [recurringCardName, setRecurringCardName] = useState('')
  const [assets, setAssets] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [paymentServices, setPaymentServices] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [goals, setGoals] = useState([])
  const [savingGoalId, setSavingGoalId] = useState(requestedSavingGoalId)
  const [savingMode, setSavingMode] = useState('transfer')
  const [savingSourceAssetId, setSavingSourceAssetId] = useState('')
  const [savingDestinationAssetId, setSavingDestinationAssetId] = useState('')
  const [notice, setNotice] = useState(null)

  const { dm, accent, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const isOnline = useOnlineStatus()

  useEffect(() => { fetchCategories(); fetchAssets(); fetchGoals() }, [])
  useEffect(() => {
    if (requestedSavingGoalId) {
      setTab('normal')
      setType('saving')
      setSavingGoalId(requestedSavingGoalId)
    }
  }, [requestedSavingGoalId])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchCategories() {
    const { data } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order')
    if (!data || data.length === 0) {
      const { data: prof } = await supabase.from('profiles').select('categories_initialized').eq('id', session.user.id).single()
      if (!prof?.categories_initialized) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        await supabase.from('profiles').update({ categories_initialized: true }).eq('id', session.user.id)
      }
      const { data: data2 } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order')
      if (data2) {
        setCategories(data2)
        const savedCategory = localStorage.getItem(`addLastCategory:${type}`)
        const first = data2.find(c => c.type === type && c.name === savedCategory) || data2.find(c => c.type === type)
        if (first) setCategory(first.name)
        const expFirst = data2.find(c => c.type === 'expense')
        if (expFirst) setRecurringCategory(expFirst.name)
      }
      return
    }
    setCategories(data)
    const savedCategory = localStorage.getItem(`addLastCategory:${type}`)
    const first = data.find(c => c.type === type && c.name === savedCategory) || data.find(c => c.type === type)
    if (first) setCategory(first.name)
    const expFirst = data.find(c => c.type === 'expense')
    if (expFirst) setRecurringCategory(expFirst.name)
  }

  async function fetchAssets() {
    const [{ data: aData }, { data: ccData }, { data: psData }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    if (aData) {
      setAssets(aData)
      const savedAssetId = localStorage.getItem('addLastAssetId')
      if (savedAssetId && aData.some(a => a.id === savedAssetId)) setSelectedAssetId(savedAssetId)
      const savedSourceId = localStorage.getItem('addLastSavingSourceAssetId')
      const savedDestinationId = localStorage.getItem('addLastSavingDestinationAssetId')
      if (savedSourceId && aData.some(a => a.id === savedSourceId)) setSavingSourceAssetId(savedSourceId)
      if (savedDestinationId && aData.some(a => a.id === savedDestinationId)) setSavingDestinationAssetId(savedDestinationId)
      setSavingMode(localStorage.getItem('addLastSavingMode') === 'direct' ? 'direct' : 'transfer')
    }
    if (ccData) setCreditCards(ccData)
    // payment_servicesからcredit_cardのみ抽出してcreditCardsとしても使う
    if (psData) {
      setPaymentServices(psData)
      // credit_cardsテーブルが空の場合はpayment_servicesのcredit_cardを使う
      if (!ccData || ccData.length === 0) {
        setCreditCards(psData.filter(p => p.kind === 'credit_card'))
      }
    }
  }

  async function fetchGoals() {
    const { data } = await supabase.from('goals')
      .select('id,label,target_amount,is_event,priority')
      .eq('user_id', session.user.id)
      .order('priority')
    if (data) {
      setGoals(data)
      const savedGoalId = localStorage.getItem('addLastSavingGoalId')
      if (!requestedSavingGoalId && savedGoalId && data.some(goal => goal.id === savedGoalId)) {
        setSavingGoalId(savedGoalId)
      } else if (!requestedSavingGoalId && data.length === 1) {
        setSavingGoalId(data[0].id)
      }
    }
  }

  function getCats(t) {
    const typeMap = { income: 'income', expense: 'expense', saving: 'saving' }
    return categories.filter(c => c.type === (typeMap[t] || 'expense'))
  }

  function handleTypeChange(t) {
    setType(t)
    const savedCategory = localStorage.getItem(`addLastCategory:${t}`)
    const first = getCats(t).find(c => c.name === savedCategory) || getCats(t)[0]
    if (first) setCategory(first.name)
  }

  function handleTabChange(t) {
    setTab(t)
    if (t === 'normal') {
      const savedType = localStorage.getItem('addLastType') || 'expense'
      setType(savedType)
      const savedCategory = localStorage.getItem(`addLastCategory:${savedType}`)
      const first = getCats(savedType).find(c => c.name === savedCategory) || getCats(savedType)[0]
      if (first) setCategory(first.name)
    } else if (t === 'deferred') {
      setCardName(''); setDeferredBillingAssetId(''); setSelectedAssetId('')
      const first = getCats('expense')[0]
      if (first) setCategory(first.name)
    }
  }

  function handleDateMode(mode) {
    setDateMode(mode)
    if (mode === 'today') {
      const d = format(new Date(), 'yyyy-MM-dd')
      setDate(d)
      setBillingMonth(format(addMonths(new Date(), 1), 'yyyy-MM'))
    } else if (mode === 'yesterday') {
      const d = format(subDays(new Date(), 1), 'yyyy-MM-dd')
      setDate(d)
      const [y, m, day] = d.split('-').map(Number)
      setBillingMonth(format(addMonths(new Date(y, m - 1, day), 1), 'yyyy-MM'))
    }
  }

  // 実際の繰り返し月数（プリセット or カスタム入力）
  const actualRecurringMonths = recurringMonths === 'custom'
    ? (parseInt(recurringMonthsCustom) || 1)
    : recurringMonths

  async function handleReceiptScan(file) {
    if (!file) return
    setReceiptLoading(true)
    const reader = new FileReader()
    reader.onload = async (e) => {
      try {
        const base64 = e.target.result.split(',')[1]
        const { data: parsed, error } = await supabase.functions.invoke('scan-receipt', {
          body: { imageBase64: base64, mediaType: file.type },
        })
        if (error) throw error
        if (parsed.amount) setAmount(String(parsed.amount))
        if (parsed.memo) setMemo(parsed.memo)
        if (parsed.category) setCategory(parsed.category)
        if (parsed.date) setDate(parsed.date)
      } catch (e) {
        console.error(e)
        setNotice({
          type: 'error', title: 'レシートを読み取れませんでした',
          message: getUserErrorMessage(e, 'レシートの読み取りに失敗しました'),
          onRetry: () => handleReceiptScan(file),
        })
      } finally {
        setReceiptLoading(false)
      }
    }
    reader.readAsDataURL(file)
  }

  async function handleSubmit() {
    if (!amount || parseInt(amount) <= 0) return alert('金額を入力してください')
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '保存できませんでした', message })
      return
    }
    if (tab === 'normal' && type === 'saving') {
      if (!savingGoalId) return alert('貯金目標を選んでください')
      if (!savingDestinationAssetId) return alert('貯金先口座を選んでください')
      if (savingMode === 'transfer' && !savingSourceAssetId) return alert('お金を出す口座を選んでください')
      if (savingMode === 'transfer' && savingSourceAssetId === savingDestinationAssetId) {
        return alert('出す口座と貯金先口座は別にしてください')
      }
    }
    setLoading(true)
    let payload = { user_id: session.user.id, amount: parseInt(amount), date, category, memo }
    if (tab === 'normal') {
      payload.type = type
      if (selectedAssetId) payload.asset_id = selectedAssetId
    } else if (tab === 'deferred') {
      if (!cardName) { setLoading(false); alert('カード / 後払いサービスを選択してください'); return }
      if (!deferredBillingAssetId) {
        const go = window.confirm('引き落とし先が設定されていません。\n\n資産管理画面で口座・財布などを登録してから設定してください。\n\n→ 資産管理画面へ移動しますか？')
        setLoading(false)
        if (go) { navigate('/assets'); return }
        return
      }
      const selectedService = paymentServices.find(p => p.name === cardName)
      if (selectedService?.kind === 'credit_card') {
        payload.type = 'credit'; payload.is_credit = true; payload.credit_card = cardName
      } else {
        payload.type = 'deferred'; payload.credit_card = cardName
      }
      payload.billing_month = billingMonth.trim()
      payload.is_paid = false
      payload.asset_id = deferredBillingAssetId
    }
    let saveError
    if (tab === 'normal' && type === 'saving') {
      const { error } = await supabase.rpc('create_goal_saving', {
        p_goal_id: savingGoalId,
        p_amount: parseInt(amount),
        p_date: date,
        p_destination_asset_id: savingDestinationAssetId,
        p_mode: savingMode,
        p_source_asset_id: savingMode === 'transfer' ? savingSourceAssetId : null,
        p_memo: memo || null,
      })
      saveError = error
    } else if (tab === 'normal' && selectedAssetId && (payload.type === 'income' || payload.type === 'expense')) {
      const { error } = await supabase.rpc('create_transaction_with_balance', {
        p_type: payload.type, p_amount: parseInt(amount), p_date: date,
        p_category: category, p_memo: memo, p_asset_id: selectedAssetId,
      })
      saveError = error
    } else {
      const { error } = await supabase.from('transactions').insert(payload)
      saveError = error
    }
    if (saveError) {
      setNotice({
        type: 'error', title: '保存できませんでした',
        message: getUserErrorMessage(saveError, '収支の保存に失敗しました'),
        onRetry: handleSubmit,
      })
      setLoading(false)
      return
    }
    localStorage.setItem('addAfterSave', afterSave)
    if (tab === 'normal') {
      localStorage.setItem('addLastType', type)
      if (type === 'saving') {
        localStorage.setItem('addLastSavingMode', savingMode)
        localStorage.setItem('addLastSavingGoalId', savingGoalId)
        localStorage.setItem('addLastSavingDestinationAssetId', savingDestinationAssetId)
        if (savingSourceAssetId) localStorage.setItem('addLastSavingSourceAssetId', savingSourceAssetId)
      } else {
        if (category) localStorage.setItem(`addLastCategory:${type}`, category)
        if (selectedAssetId) localStorage.setItem('addLastAssetId', selectedAssetId)
        else localStorage.removeItem('addLastAssetId')
      }
    }
    setDone(true)
    setTimeout(() => {
      setDone(false)
      setAmount('')
      setMemo('')
      if (afterSave === 'continue') {
        amountInputRef.current?.focus()
        return
      }
      navigate(afterSave === 'list' ? '/list' : '/')
    }, 900)
    setLoading(false)
  }

  async function handleRecurring() {
    if (!recurringName || !recurringAmount) return alert('名前と金額を入力してください')
    setLoading(true)
    const { error } = await supabase.from('recurring_schedules').insert({
      user_id: session.user.id, name: recurringName, amount: parseInt(recurringAmount),
      category: recurringCategory, payment_day: parseInt(recurringDay),
      payment_months: actualRecurringMonths,
      asset_id: recurringAssetId || null, credit_card: recurringCardName || null,
      is_credit: !!recurringCardName, is_active: true,
    })
    if (error) {
      setNotice({
        type: 'error', title: '定期払いを保存できませんでした',
        message: getUserErrorMessage(error, '定期払いの保存に失敗しました'),
        onRetry: handleRecurring,
      })
      setLoading(false)
      return
    }
    setDone(true)
    setTimeout(() => { setDone(false); navigate('/') }, 900)
    setLoading(false)
  }

  async function handleTransfer() {
    if (!transferAmount || parseInt(transferAmount) <= 0) return alert('金額を入力してください')
    if (!transferFrom) return alert('振替元を選んでください')
    if (!transferTo) return alert('振替先を選んでください')
    if (transferFrom === transferTo) return alert('振替元と振替先は別の資産を選んでください')
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '振替できませんでした', message })
      return
    }
    setLoading(true)
    const amt = parseInt(transferAmount)
    const { error } = await supabase.rpc('transfer_between_assets', {
      p_from_asset_id: transferFrom,
      p_to_asset_id: transferTo,
      p_amount: amt,
      p_date: format(new Date(), 'yyyy-MM-dd'),
      p_memo: transferMemo || null,
    })
    if (error) {
      console.error(error)
      setNotice({
        type: 'error', title: '振替できませんでした',
        message: getUserErrorMessage(error, '振替に失敗しました'),
        onRetry: handleTransfer,
      })
      setLoading(false)
      return
    }
    setDone(true)
    setTimeout(() => { setDone(false); setTransferAmount(''); setTransferMemo(''); setTransferFrom(''); setTransferTo(''); navigate('/') }, 900)
    setLoading(false)
  }

  // 共通スタイル
  const inputStyle = {
    width: '100%', padding: '13px 14px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '15px', background: inputBg,
    outline: 'none', color: ink, boxSizing: 'border-box',
  }
  const labelStyle = { fontSize: '13px', color: muted, marginBottom: '7px', display: 'block', fontWeight: '500' }
  const sectionGap = { marginBottom: '12px' }

  // カテゴリボタン
  const CatButtons = ({ catType }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
      {getCats(catType).map(c => (
        <button key={c.id} onClick={() => setCategory(c.name)} style={{
          padding: '11px 14px', borderRadius: '12px', fontSize: '14px', cursor: 'pointer',
          border: `2px solid ${category === c.name ? c.color : border}`,
          background: category === c.name ? c.color : surface,
          color: category === c.name ? '#fff' : ink,
          fontWeight: category === c.name ? '600' : '400',
          display: 'flex', alignItems: 'center', gap: '8px', textAlign: 'left',
        }}>
          {c.icon && !c.icon.startsWith('ti-') ? (
            <CatIcon id={c.icon} size={17} color={category === c.name ? 'rgba(255,255,255,0.9)' : c.color} />
          ) : (
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: category === c.name ? 'rgba(255,255,255,0.8)' : c.color, display: 'inline-block', flexShrink: 0 }} />
          )}
          {c.name}
        </button>
      ))}
    </div>
  )

  // 資産ボタン
  const AssetButtons = ({ value, onChange, excludeCredit = false }) => {
    const list = excludeCredit ? assets.filter(a => a.type !== 'credit') : assets
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button onClick={() => onChange('')} style={{
          padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
          border: `2px solid ${value === '' ? ink : border}`,
          background: value === '' ? ink : surface, color: value === '' ? bg : ink,
        }}>未選択</button>
        {list.map(a => (
          <button key={a.id} onClick={() => onChange(a.id)} style={{
            padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
            border: `2px solid ${value === a.id ? a.color : border}`,
            background: value === a.id ? a.color : surface,
            color: value === a.id ? '#fff' : ink,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <AssetIcon type={a.type} size={14} />
            <span>{a.name}</span>
            <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
          </button>
        ))}
      </div>
    )
  }

  // 定期払いのクレカ一覧（payment_servicesのcredit_card種別 + credit_cardsテーブル両方対応）
  const recurringCreditCardList = (() => {
    const fromPs = paymentServices.filter(p => p.kind === 'credit_card')
    if (fromPs.length > 0) return fromPs
    return creditCards
  })()

  const isSideNav = navStyle === 'side'

  return (
    <div style={{
      paddingLeft: 0,
      background: bg, minHeight: '100vh',
      boxSizing: 'border-box',
    }}>
    <div style={{
      paddingBottom: isSideNav ? '20px' : '80px',
      maxWidth: '700px', margin: '0 auto',
      color: ink, minHeight: '100vh',
      boxSizing: 'border-box', overflowX: 'hidden',
    }}>

      {showCatManager && (
        <CategoryManager session={session} darkMode={darkMode} accentColor={accentColor}
          onClose={() => { setShowCatManager(false); setCatManagerKey(k => k + 1); fetchCategories(); fetchAssets() }} />
      )}

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>収支を追加</div>
          </div>
          <button onClick={() => setShowCatManager(true)} style={{
            background: surface, border: `1px solid ${accent}`, color: accent,
            padding: '8px 14px', borderRadius: '20px', fontSize: '12px',
            cursor: 'pointer', fontWeight: '600', flexShrink: 0,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <AddIcn type="gear" size={13} color={accent} /> カテゴリ管理
          </button>
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => handleTabChange(t.key)} style={{
            flex: 1, padding: '8px 4px', background: 'none', border: 'none',
            borderBottom: tab === t.key ? `2px solid ${accent}` : '2px solid transparent',
            fontSize: '12px', cursor: 'pointer',
            color: tab === t.key ? accent : muted,
            fontWeight: tab === t.key ? '700' : '400',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
          }}>
            <AddIcn type={t.icn} size={17} color={tab === t.key ? accent : muted} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div style={{ padding: '12px 16px', boxSizing: 'border-box' }}>

        {/* ── 通常タブ ── */}
        {tab === 'normal' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '12px' }}>
              {[
                { key: 'income',  label: '収入', icn: null,     color: dm ? '#4ade80' : '#16a34a' },
                { key: 'expense', label: '支出', icn: null,     color: dm ? '#f87171' : '#dc2626' },
                { key: 'saving',  label: '貯金', icn: 'piggy',  color: accent },
              ].map(t => (
                <button key={t.key} onClick={() => handleTypeChange(t.key)} style={{
                  padding: '14px 4px', borderRadius: '12px', fontSize: '13px', cursor: 'pointer',
                  border: `2px solid ${type === t.key ? t.color : border}`,
                  background: type === t.key ? (dm ? t.color + '22' : t.color + '12') : surface,
                  color: type === t.key ? t.color : muted,
                  fontWeight: type === t.key ? '700' : '400',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                  boxSizing: 'border-box',
                }}>
                  {t.icn
                    ? <AddIcn type={t.icn} size={18} color={type === t.key ? t.color : muted} />
                    : <span style={{ fontSize: '18px', fontWeight: '700', lineHeight: 1 }}>{t.key === 'income' ? '＋' : '－'}</span>
                  }
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* 金額 */}
            <div style={{ marginBottom: showNumpad ? '8px' : sectionGap.marginBottom }}>
              <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
                <span>金額</span>
                <button onClick={() => setShowNumpad(v => !v)} style={{ fontSize: '10px', color: accent, background: 'none', border: `1px solid ${accent}`, borderRadius: '6px', padding: '2px 8px', cursor: 'pointer' }}>
                  {showNumpad ? 'キーボード' : 'テンキー'}
                </button>
              </label>
              <input ref={amountInputRef} type="number" value={amount} onChange={e => setAmount(e.target.value)}
                readOnly={showNumpad}
                placeholder="0" style={{ ...inputStyle, fontSize: '24px', fontWeight: '700', textAlign: 'right', paddingRight: '14px' }} />
            </div>
            {showNumpad && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '10px', marginBottom: sectionGap.marginBottom, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {['7','8','9','4','5','6','1','2','3','000','0','⌫'].map(k => (
                  <button key={k} onClick={() => {
                    if (k === '⌫') setAmount(v => v.slice(0, -1))
                    else setAmount(v => (v === '0' ? k : v + k).replace(/^0+(\d)/, '$1'))
                  }} style={{
                    padding: '18px 8px', borderRadius: '10px', fontSize: '20px', fontWeight: '600',
                    border: `1px solid ${border}`, background: k === '⌫' ? (dm ? '#2a1010' : '#fdf5f3') : surface,
                    color: k === '⌫' ? '#c8553d' : ink, cursor: 'pointer',
                  }}>{k}</button>
                ))}
              </div>
            )}

            {type === 'saving' ? (
              <>
                <div style={sectionGap}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label style={{ ...labelStyle, marginBottom: 0 }}>貯金目標 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                    <button onClick={() => navigate('/goals')} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>目標を管理</button>
                  </div>
                  {goals.length === 0 ? (
                    <button onClick={() => navigate('/goals')} style={{ width: '100%', padding: '12px', border: `1px dashed ${accent}`, borderRadius: '12px', background: surface, color: accent, cursor: 'pointer' }}>
                      先に貯金目標を作る
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {goals.map(goal => (
                        <button key={goal.id} onClick={() => setSavingGoalId(goal.id)} style={{
                          padding: '9px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                          border: `2px solid ${savingGoalId === goal.id ? accent : border}`,
                          background: savingGoalId === goal.id ? accent : surface,
                          color: savingGoalId === goal.id ? '#fff' : ink,
                          fontWeight: savingGoalId === goal.id ? '700' : '400',
                        }}>{goal.label}</button>
                      ))}
                    </div>
                  )}
                </div>

                <div style={sectionGap}>
                  <label style={labelStyle}>貯金方法</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    {[
                      { key: 'transfer', label: '口座から移す', description: '元の口座も残高更新' },
                      { key: 'direct', label: '直接入れる', description: '貯金先だけを増やす' },
                    ].map(option => (
                      <button key={option.key} onClick={() => setSavingMode(option.key)} style={{
                        padding: '11px 8px', borderRadius: '12px', cursor: 'pointer',
                        border: `2px solid ${savingMode === option.key ? accent : border}`,
                        background: savingMode === option.key ? accentLight : surface,
                        color: savingMode === option.key ? accent : ink,
                        textAlign: 'left',
                      }}>
                        <div style={{ fontSize: '13px', fontWeight: '700' }}>{option.label}</div>
                        <div style={{ fontSize: '10px', color: muted, marginTop: '3px' }}>{option.description}</div>
                      </button>
                    ))}
                  </div>
                  {savingMode === 'direct' && (
                    <div style={{ marginTop: '7px', fontSize: '11px', color: muted }}>
                      アプリに登録していない現金・口座などから入れる場合に使います。
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div style={sectionGap}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>カテゴリ</label>
                  <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
                </div>
                <CatButtons catType={type} />
              </div>
            )}

            {type === 'saving' ? (
              <>
                {savingMode === 'transfer' && (
                  <div style={sectionGap}>
                    <label style={labelStyle}>お金を出す口座 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                    <AssetButtons value={savingSourceAssetId} onChange={setSavingSourceAssetId} excludeCredit />
                  </div>
                )}
                <div style={sectionGap}>
                  <label style={labelStyle}>お金を入れる口座 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                  <AssetButtons value={savingDestinationAssetId} onChange={setSavingDestinationAssetId} excludeCredit />
                </div>
              </>
            ) : (
              <div style={sectionGap}>
                <label style={labelStyle}>口座・資産（任意）</label>
                <AssetButtons value={selectedAssetId} onChange={setSelectedAssetId} />
              </div>
            )}

            {/* 日付 */}
            <div style={sectionGap}>
              <label style={labelStyle}>日付</label>
              <div style={{ display: 'flex', gap: '6px', marginBottom: dateMode === 'custom' ? '8px' : 0 }}>
                {[
                  { mode: 'today', label: '今日' },
                  { mode: 'yesterday', label: '昨日' },
                  { mode: 'custom', label: '指定' },
                ].map(opt => (
                  <button key={opt.mode} onClick={() => handleDateMode(opt.mode)} style={{
                    flex: 1, padding: '11px 4px', borderRadius: '10px', fontSize: '14px', cursor: 'pointer',
                    border: `1.5px solid ${dateMode === opt.mode ? accent : border}`,
                    background: dateMode === opt.mode ? accent : surface,
                    color: dateMode === opt.mode ? '#fff' : muted,
                    fontWeight: dateMode === opt.mode ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
              {dateMode === 'custom' && (
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
              )}
            </div>

            {/* メモ */}
            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)}
                placeholder={type === 'saving' ? '例：今月の先取り貯金' : '例：ランチ、ユニクロ...'} style={inputStyle} />
            </div>

            {/* 遷移先選択 */}
            <details style={{ marginBottom: '12px', background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '9px 11px' }}>
              <summary style={{ fontSize: '12px', color: muted, cursor: 'pointer' }}>
                保存後：{afterSave === 'home' ? 'ホームへ移動' : afterSave === 'list' ? '明細へ移動' : '続けて入力'}
              </summary>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                {[
                  { key: 'home', label: 'ホーム', icn: 'home' },
                  { key: 'list', label: '明細', icn: 'list' },
                  { key: 'continue', label: '続けて入力', icn: 'repeat' },
                ].map(opt => (
                  <button key={opt.key} onClick={() => setAfterSave(opt.key)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${afterSave === opt.key ? accent : border}`,
                    background: afterSave === opt.key ? accent : surface,
                    color: afterSave === opt.key ? '#fff' : muted,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <AddIcn type={opt.icn} size={12} color={afterSave === opt.key ? '#fff' : muted} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </details>

            {/* レシート撮影ボタン */}
            {type !== 'saving' && <label style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
              width: '100%', padding: '12px', marginBottom: '12px',
              background: surface, border: `1.5px dashed ${border}`,
              borderRadius: '12px', fontSize: '13px', color: muted,
              cursor: receiptLoading ? 'wait' : 'pointer', boxSizing: 'border-box',
            }}>
              <AddIcn type="camera" size={14} color={muted} />
              {receiptLoading ? '読み取り中...' : 'レシートを撮影・選択して自動入力'}
              <input type="file" accept="image/*" capture="environment" onChange={e => e.target.files[0] && handleReceiptScan(e.target.files[0])} style={{ display: 'none' }} />
            </label>}

            {amount && parseInt(amount) > 0 && (
              <div style={{
                marginTop: '14px', padding: '10px 12px', borderRadius: '10px',
                background: accentLight, color: ink, fontSize: '13px',
                display: 'flex', justifyContent: 'space-between', gap: '12px',
              }}>
                <span>
                  {type === 'income' ? '収入' : type === 'saving' ? '貯金' : '支出'} · {
                    type === 'saving'
                      ? (goals.find(goal => goal.id === savingGoalId)?.label || '目標未選択')
                      : (category || 'カテゴリ未選択')
                  }
                </span>
                <strong style={{ color: accent, whiteSpace: 'nowrap' }}>¥{parseInt(amount).toLocaleString()}</strong>
              </div>
            )}

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '12px', color: dm ? '#fca5a5' : '#b91c1c' }}>
                <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
              </div>
            )}
            <button onClick={handleSubmit} disabled={loading || !isOnline} style={{
              width: '100%', padding: '18px', background: done ? (dm ? '#4ade80' : '#16a34a') : accent,
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '17px', fontWeight: '700', cursor: (loading || !isOnline) ? 'not-allowed' : 'pointer',
              opacity: (loading || !isOnline) ? 0.7 : 1, transition: 'background 0.3s',
              marginTop: '16px',
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 追加しました！</span>
                : loading ? '処理中...'
                : !isOnline ? 'オフラインでは利用できません'
                : type === 'saving' ? '貯金する' : '追加する'}
            </button>
          </>
        )}

        {/* ── 後払い・クレカタブ ── */}
        {tab === 'deferred' && (
          <>
            <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: accent, lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AddIcn type="card" size={14} color={accent} /><span>クレカ・後払いを記録します。使った日を入力すると請求月を自動計算します</span>
            </div>

            {/* 金額 */}
            <div style={sectionGap}>
              <label style={labelStyle}>使った金額</label>
              <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '22px', fontWeight: '700', textAlign: 'right' }} />
            </div>

            {/* 日付 */}
            <div style={sectionGap}>
              <label style={labelStyle}>使った日付</label>
              <div style={{ display: 'flex', gap: '6px', marginBottom: dateMode === 'custom' ? '8px' : 0 }}>
                {[
                  { mode: 'today', label: '今日' },
                  { mode: 'yesterday', label: '昨日' },
                  { mode: 'custom', label: '指定' },
                ].map(opt => (
                  <button key={opt.mode} onClick={() => handleDateMode(opt.mode)} style={{
                    flex: 1, padding: '11px 4px', borderRadius: '10px', fontSize: '14px', cursor: 'pointer',
                    border: `1.5px solid ${dateMode === opt.mode ? accent : border}`,
                    background: dateMode === opt.mode ? accent : surface,
                    color: dateMode === opt.mode ? '#fff' : muted,
                    fontWeight: dateMode === opt.mode ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
              {dateMode === 'custom' && (
                <input type="date" value={date} onChange={e => {
                  setDate(e.target.value)
                  const [y, m, d] = e.target.value.split('-').map(Number)
                  setBillingMonth(format(addMonths(new Date(y, m - 1, d), 1), 'yyyy-MM'))
                }} style={inputStyle} />
              )}
            </div>

            {/* 請求月バッジ */}
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12px', color: muted }}>請求月（自動計算）</span>
              <span style={{ fontSize: '16px', fontWeight: '700', color: accent }}>
                {billingMonth.replace('-', '年')}月
              </span>
            </div>

            {/* カード選択 */}
            <div style={sectionGap}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>カード / 後払いサービス <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
              </div>
              {paymentServices.length === 0 ? (
                <div style={{ fontSize: '13px', color: muted, padding: '12px', background: surface, borderRadius: '12px', border: `1px solid ${border}`, textAlign: 'center' }}>
                  カテゴリ管理からクレカ・後払いサービスを登録してください
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {paymentServices.map(p => (
                    <button key={p.id} onClick={() => {
                      setCardName(p.name)
                      const billingMap = (() => { try { return JSON.parse(localStorage.getItem('psBilling') || '{}') } catch { return {} } })()
                      const billingId = billingMap[String(p.id)] || p.billing_asset_id || creditCards.find(c => c.name === p.name)?.billing_asset_id
                      if (billingId) setDeferredBillingAssetId(billingId)
                    }} style={{
                      padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                      border: `2px solid ${cardName === p.name ? p.color : border}`,
                      background: cardName === p.name ? p.color : surface,
                      color: cardName === p.name ? '#fff' : ink,
                      fontWeight: cardName === p.name ? '600' : '400',
                    }}>
                      <AddIcn type={p.kind === 'credit_card' ? 'card' : 'box'} size={12} color={cardName === p.name ? '#fff' : (p.color || accent)} /> {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* カテゴリ */}
            <div style={sectionGap}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>カテゴリ</label>
                <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
              </div>
              <CatButtons catType="expense" />
            </div>

            {/* メモ */}
            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)}
                placeholder="例：ユニクロ、SHEIN注文..." style={inputStyle} />
            </div>

            {/* 引き落とし先 */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>引き落とし先 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
              <AssetButtons value={deferredBillingAssetId} onChange={setDeferredBillingAssetId} />
            </div>

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '12px', color: dm ? '#fca5a5' : '#b91c1c' }}>
                <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
              </div>
            )}
            <button onClick={handleSubmit} disabled={loading || !isOnline} style={{
              width: '100%', padding: '18px', background: done ? (dm ? '#4ade80' : '#16a34a') : accent,
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '17px', fontWeight: '700', cursor: (loading || !isOnline) ? 'not-allowed' : 'pointer',
              opacity: (loading || !isOnline) ? 0.7 : 1, transition: 'background 0.3s',
              marginTop: '24px',
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 追加しました！</span>
                : loading ? '処理中...'
                : !isOnline ? 'オフラインでは利用できません'
                : '追加する'}
            </button>
          </>
        )}

        {/* ── 定期タブ ── */}
        {tab === 'recurring' && (
          <>
            <div style={{ background: dm ? '#1a1800' : '#fdf9ed', border: `1px solid ${dm ? '#3a3000' : '#f0d080'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: dm ? '#d4a800' : '#b8860b', lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AddIcn type="repeat" size={14} color={dm ? '#d4a800' : '#b8860b'} /><span>一度登録すると毎月（または数ヶ月ごと）自動で記録されます</span>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>支出名</label>
              <input type="text" value={recurringName} onChange={e => setRecurringName(e.target.value)}
                placeholder="例：Netflix、家賃..." style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionGap }}>
              <div>
                <label style={labelStyle}>金額</label>
                <input type="number" value={recurringAmount} onChange={e => setRecurringAmount(e.target.value)}
                  placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
              </div>
              <div>
                <label style={labelStyle}>毎月何日</label>
                <input type="number" value={recurringDay} onChange={e => setRecurringDay(parseInt(e.target.value))}
                  min={1} max={28} style={inputStyle} />
              </div>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats('expense').map(c => (
                  <button key={c.id} onClick={() => setRecurringCategory(c.name)} style={{
                    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${recurringCategory === c.name ? c.color : border}`,
                    background: recurringCategory === c.name ? c.color : surface,
                    color: recurringCategory === c.name ? '#fff' : ink,
                    fontWeight: recurringCategory === c.name ? '600' : '400',
                    display: 'flex', alignItems: 'center', gap: '6px',
                  }}>
                    {c.icon && !c.icon.startsWith('ti-') ? (
                      <CatIcon id={c.icon} size={14} color={recurringCategory === c.name ? 'rgba(255,255,255,0.9)' : c.color} />
                    ) : (
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: recurringCategory === c.name ? 'rgba(255,255,255,0.8)' : c.color, display: 'inline-block', flexShrink: 0 }} />
                    )}
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 繰り返し間隔（プリセット＋直接入力） ── */}
            <div style={sectionGap}>
              <label style={labelStyle}>繰り返し間隔</label>
              {/* 直接入力欄（常時表示） */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <input
                  type="number"
                  value={recurringMonthsCustom}
                  onChange={e => {
                    setRecurringMonths('custom')
                    setRecurringMonthsCustom(e.target.value)
                  }}
                  onBlur={e => {
                    const v = Math.max(1, Math.min(24, parseInt(e.target.value) || 1))
                    setRecurringMonthsCustom(String(v))
                  }}
                  min={1}
                  max={24}
                  style={{ ...inputStyle, maxWidth: '80px', textAlign: 'center', fontSize: '18px', fontWeight: '700' }}
                />
                <span style={{ fontSize: '14px', color: muted }}>ヶ月ごと</span>
              </div>
              {/* プリセットショートカット */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '6px' }}>
                {[
                  { val: 1, label: '毎月' },
                  { val: 2, label: '2ヶ月' },
                  { val: 3, label: '3ヶ月' },
                  { val: 6, label: '半年' },
                ].map(opt => (
                  <button key={opt.val} onClick={() => { setRecurringMonths('custom'); setRecurringMonthsCustom(String(opt.val)) }} style={{
                    padding: '8px 2px', borderRadius: '10px', fontSize: '12px', cursor: 'pointer',
                    border: `2px solid ${actualRecurringMonths === opt.val ? dm ? '#d4a800' : '#b8860b' : border}`,
                    background: actualRecurringMonths === opt.val ? (dm ? '#d4a800' : '#b8860b') : surface,
                    color: actualRecurringMonths === opt.val ? '#fff' : muted,
                    fontWeight: actualRecurringMonths === opt.val ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
            </div>

            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: muted, display: 'flex', alignItems: 'center', gap: '5px' }}><AddIcn type="calendar" size={13} color={muted} /> 毎月{recurringDay}日 · {actualRecurringMonths === 1 ? '毎月' : `${actualRecurringMonths}ヶ月ごと`}</span>
              <span style={{ fontSize: '14px', fontWeight: '700', color: dm ? '#d4a800' : '#b8860b' }}>今月から自動登録</span>
            </div>

            {/* 支払い元 */}
            <div style={sectionGap}>
              <label style={labelStyle}>支払い元（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                {[
                  { key: '',       label: '未設定', icn: null    },
                  { key: 'asset',  label: '口座',   icn: 'bank'  },
                  { key: 'credit', label: 'クレカ', icn: 'card'  },
                ].map(opt => (
                  <button key={opt.key} onClick={() => { setRecurringPaymentType(opt.key); setRecurringAssetId(''); setRecurringCardName('') }} style={{
                    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${recurringPaymentType === opt.key ? accent : border}`,
                    background: recurringPaymentType === opt.key ? accent : surface,
                    color: recurringPaymentType === opt.key ? '#fff' : muted,
                    fontWeight: recurringPaymentType === opt.key ? '600' : '400',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    {opt.icn && <AddIcn type={opt.icn} size={13} color={recurringPaymentType === opt.key ? '#fff' : muted} />}
                    {opt.label}
                  </button>
                ))}
              </div>
              {recurringPaymentType === 'asset' && (
                <AssetButtons value={recurringAssetId} onChange={setRecurringAssetId} />
              )}
              {recurringPaymentType === 'credit' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {recurringCreditCardList.length === 0 ? (
                    <div style={{ fontSize: '13px', color: muted, padding: '10px 12px', background: surface, borderRadius: '10px', border: `1px solid ${border}` }}>
                      カテゴリ管理からクレカを登録してください
                    </div>
                  ) : (
                    recurringCreditCardList.map(c => (
                      <button key={c.id} onClick={() => setRecurringCardName(c.name)} style={{
                        padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                        border: `2px solid ${recurringCardName === c.name ? c.color : border}`,
                        background: recurringCardName === c.name ? c.color : surface,
                        color: recurringCardName === c.name ? '#fff' : ink,
                        display: 'flex', alignItems: 'center', gap: '5px',
                      }}><AddIcn type="card" size={12} color={recurringCardName === c.name ? '#fff' : (c.color || accent)} /> {c.name}</button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button onClick={handleRecurring} disabled={loading} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#d4a800' : '#b8860b'),
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 登録しました！</span>
                : loading ? '登録中...'
                : <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="repeat" size={17} color="#fff" /> 定期支出を登録する</span>}
            </button>
          </>
        )}

        {/* ── 振替タブ ── */}
        {tab === 'transfer' && (
          <>
            <div style={{ background: dm ? '#0d1628' : '#eff6ff', border: `1px solid ${dm ? '#1e3a6e' : '#bfdbfe'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: dm ? '#60a5fa' : '#1d4ed8', lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AddIcn type="swap" size={14} color={dm ? '#60a5fa' : '#1d4ed8'} /><span>資産間の移動です。総資産は変わりません。</span>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>金額</label>
              <input type="number" value={transferAmount} onChange={e => setTransferAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>振替元（どこから）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.map(a => (
                  <button key={a.id} onClick={() => setTransferFrom(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${transferFrom === a.id ? a.color : border}`,
                    background: transferFrom === a.id ? a.color : surface,
                    color: transferFrom === a.id ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <AssetIcon type={a.type} size={14} /><span>{a.name}</span>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ textAlign: 'center', marginBottom: '18px', display: 'flex', justifyContent: 'center' }}>
              <AddIcn type="arrow-down" size={28} color={dm ? '#60a5fa' : '#3b82f6'} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>振替先（どこへ）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.filter(a => a.id !== transferFrom).map(a => (
                  <button key={a.id} onClick={() => setTransferTo(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${transferTo === a.id ? a.color : border}`,
                    background: transferTo === a.id ? a.color : surface,
                    color: transferTo === a.id ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <AssetIcon type={a.type} size={14} /><span>{a.name}</span>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={transferMemo} onChange={e => setTransferMemo(e.target.value)}
                placeholder="例：貯蓄用に移動" style={inputStyle} />
            </div>

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', fontSize: '12px', color: dm ? '#fca5a5' : '#b91c1c' }}>
                <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
              </div>
            )}
            <button onClick={handleTransfer} disabled={loading || !isOnline} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#60a5fa' : '#3b82f6'),
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: (loading || !isOnline) ? 'not-allowed' : 'pointer',
              opacity: (loading || !isOnline) ? 0.7 : 1,
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 振替しました！</span>
                : loading ? '処理中...'
                : !isOnline ? 'オフラインでは利用できません'
                : <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="swap" size={17} color="#fff" /> 振替する</span>}
            </button>
          </>
        )}

      </div>
      </div>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
    </div>
  )
}
